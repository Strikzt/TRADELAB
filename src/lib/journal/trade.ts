import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ExecutionRow, TradeImageRow, TradeReviewRow, TradeRow } from "@/lib/types/database";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TradeDetail = {
  trade: TradeRow;
  executions: ExecutionRow[];
  review: TradeReviewRow | null;
  tagIds: string[];
  images: TradeImageRow[];
};

/** Una operación con todo lo suyo, o null si no existe o no se puede ver. */
export async function loadTrade(id: string): Promise<TradeDetail | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data: trade } = await supabase.from("trades").select("*").eq("id", id).maybeSingle();
  if (!trade) return null;

  const [executions, review, tags, images] = await Promise.all([
    supabase.from("executions").select("*").eq("trade_id", id).order("executed_at").order("created_at"),
    supabase.from("trade_reviews").select("*").eq("trade_id", id).maybeSingle(),
    supabase.from("trade_tags").select("tag_id").eq("trade_id", id),
    supabase.from("trade_images").select("*").eq("trade_id", id).order("sort_order").order("created_at"),
  ]);

  return {
    trade,
    executions: executions.data ?? [],
    review: review.data ?? null,
    tagIds: (tags.data ?? []).map((t) => t.tag_id),
    images: images.data ?? [],
  };
}
