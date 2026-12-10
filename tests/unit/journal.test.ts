import { describe, expect, it } from "vitest";
import { tradeSchema } from "@/lib/validation/trade";
import { utcToZonedParts, zonedToUtc } from "@/lib/time";
import { formatDuration, formatPnl, formatR } from "@/lib/journal/labels";

const base = {
  account_id: "00000000-0000-4000-8000-000000000001",
  instrument_id: "00000000-0000-4000-8000-000000000002",
  direction: "long",
  executions: [{ side: "buy", quantity: "2", price: "21000,25", date: "2026-03-10", time: "09:30", commission: "", fees: "" }],
  review: { followed_plan: "", fomo: "no", confidence: "7" },
  tag_ids: [],
};

describe("validación del formulario de operación", () => {
  it("normaliza la coma decimal y deja vacíos como undefined/null", () => {
    const r = tradeSchema.parse(base);
    expect(r.executions[0]).toMatchObject({ quantity: 2, price: "21000.25", commission: undefined, fees: undefined });
    expect(r.review).toMatchObject({ followed_plan: null, fomo: false, confidence: 7, emotion_before: null, notes: null });
  });

  it("marca el campo exacto que falla dentro de las ejecuciones", () => {
    const r = tradeSchema.safeParse({
      ...base,
      executions: [{ ...base.executions[0], price: "21.000,5" }, { ...base.executions[0], quantity: "0" }],
    });
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path.join("."));
    expect(paths).toContain("executions.0.price");
    expect(paths).toContain("executions.1.quantity");
  });

  it("rechaza precios no positivos, comisiones negativas y horas inválidas", () => {
    const r = tradeSchema.safeParse({
      ...base,
      executions: [{ ...base.executions[0], price: "0", commission: "-1", time: "25:00" }],
    });
    const paths = r.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["executions.0.price", "executions.0.commission", "executions.0.time"]));
  });

  it("exige al menos una ejecución", () => {
    expect(tradeSchema.safeParse({ ...base, executions: [] }).success).toBe(false);
  });
});

describe("hora local ↔ UTC", () => {
  it("ida y vuelta conserva fecha y hora con segundos", () => {
    const utc = zonedToUtc("2026-03-10", "09:30:15", "America/Montevideo");
    expect(utc.toISOString()).toBe("2026-03-10T12:30:15.000Z");
    expect(utcToZonedParts(utc, "America/Montevideo")).toEqual({ date: "2026-03-10", time: "09:30:15" });
  });

  it("cambia de fecha cuando corresponde", () => {
    expect(utcToZonedParts("2026-01-16T01:30:00Z", "America/New_York")).toEqual({ date: "2026-01-15", time: "20:30:00" });
  });
});

describe("formatos del journal", () => {
  it("muestra signo y nunca colorea con texto el cero", () => {
    expect(formatPnl("1000")).toMatch(/^\+/);
    expect(formatPnl("-250")).toMatch(/^−/);
    expect(formatPnl(null)).toBe("—");
    expect(formatR("1.988")).toBe("+1,99R");
    expect(formatR("-0.833333")).toBe("−0,83R");
  });

  it("duraciones legibles", () => {
    expect(formatDuration(45)).toBe("45 s");
    expect(formatDuration(2100)).toBe("35 min");
    expect(formatDuration(3900)).toBe("1 h 05 min");
    expect(formatDuration(null)).toBe("—");
  });
});
