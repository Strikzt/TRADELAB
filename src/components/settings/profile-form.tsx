"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Field, Input, Select, fieldA11y } from "@/components/ui/field";
import { Button, SubmitButton } from "@/components/ui/button";
import { Avatar } from "@/components/ui/misc";
import { createClient } from "@/lib/supabase/client";
import { removeAvatar, setAvatar, updateProfile } from "@/app/(app)/configuracion/perfil/actions";
import type { ActionResult } from "@/lib/actions";

type ProfileFormProps = {
  profile: {
    id: string;
    full_name: string;
    username: string;
    email: string;
    timezone: string;
    avatar_path: string | null;
    week_start: "monday" | "sunday";
    pnl_display: "usd" | "r";
  };
  timezones: { value: string; label: string }[];
};

const errs = (s: ActionResult | null, k: string) => (s && !s.ok ? s.fieldErrors?.[k] : undefined);

export function ProfileForm({ profile, timezones }: ProfileFormProps) {
  const [state, action] = useActionState(updateProfile, null);

  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message ?? "Guardado.");
    else toast.error(state.error);
  }, [state]);

  const v = (k: string, fallback: string) => (state && !state.ok ? state.values?.[k] ?? fallback : fallback);

  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Nombre" htmlFor="full_name" error={errs(state, "full_name")}>
          <Input {...fieldA11y("full_name", errs(state, "full_name"))} defaultValue={v("full_name", profile.full_name)} required />
        </Field>
        <Field label="Usuario" htmlFor="username" error={errs(state, "username")} hint="Minúsculas, números o guion bajo.">
          <Input
            {...fieldA11y("username", errs(state, "username"), true)}
            defaultValue={v("username", profile.username)}
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </Field>
        <Field label="Email" htmlFor="email" hint="Para cambiarlo, pedíselo a un administrador.">
          <Input id="email" value={profile.email} disabled readOnly aria-describedby="email-hint" />
        </Field>
        <Field
          label="Zona horaria"
          htmlFor="timezone"
          error={errs(state, "timezone")}
          hint="Las horas se guardan en UTC y se muestran en tu zona."
        >
          <Select {...fieldA11y("timezone", errs(state, "timezone"), true)} defaultValue={v("timezone", profile.timezone)}>
            {timezones.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Moneda de referencia"
          htmlFor="base_currency"
          hint="Los futuros configurados cotizan en USD. Otras monedas necesitan conversión y quedan para más adelante."
        >
          <Select id="base_currency" disabled defaultValue="USD" aria-describedby="base_currency-hint">
            <option value="USD">USD — dólar estadounidense</option>
          </Select>
        </Field>
      </div>

      <fieldset className="grid gap-5 border-t border-line pt-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm text-faint">Preferencias de visualización</legend>
        <Field
          label="La semana empieza el"
          htmlFor="week_start"
          error={errs(state, "week_start")}
          hint="Se usa en el calendario de rendimiento."
        >
          <Select {...fieldA11y("week_start", errs(state, "week_start"), true)} defaultValue={v("week_start", profile.week_start)}>
            <option value="monday">Lunes</option>
            <option value="sunday">Domingo</option>
          </Select>
        </Field>
        <Field
          label="Mostrar resultados en"
          htmlFor="pnl_display"
          error={errs(state, "pnl_display")}
          hint="Vista por defecto en el journal y el dashboard."
        >
          <Select {...fieldA11y("pnl_display", errs(state, "pnl_display"), true)} defaultValue={v("pnl_display", profile.pnl_display)}>
            <option value="usd">Dólares (P&amp;L neto)</option>
            <option value="r">Múltiplos de R</option>
          </Select>
        </Field>
      </fieldset>

      <div className="flex justify-end border-t border-line pt-5">
        <SubmitButton>Guardar cambios</SubmitButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------

const MAX_SIDE = 512;

/** Reduce la imagen a 512 px (WebP) antes de subirla. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo procesar la imagen"))), "image/webp", 0.88),
  );
}

export function AvatarUploader({ userId, name, path }: { userId: string; name: string; path: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [removing, startRemoving] = useTransition();

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error("Usá una imagen PNG, JPG o WebP.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("La imagen pesa más de 10 MB.");
      return;
    }
    setBusy(true);
    try {
      const blob = await shrink(file);
      const objectPath = `${userId}/avatar-${Date.now()}.webp`;
      const { error } = await createClient()
        .storage.from("avatars")
        .upload(objectPath, blob, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
      if (error) throw error;
      const result = await setAvatar({ path: objectPath });
      if (result.ok) toast.success(result.message ?? "Foto actualizada.");
      else toast.error(result.error);
    } catch {
      toast.error("No se pudo subir la foto. Probá con otra imagen.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-4">
      <Avatar name={name} path={path} size={64} />
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          id="avatar"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <Button type="button" size="sm" pending={busy} onClick={() => input.current?.click()}>
          {path ? "Cambiar foto" : "Subir foto"}
        </Button>
        {path && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            pending={removing}
            onClick={() =>
              startRemoving(async () => {
                const r = await removeAvatar();
                if (r.ok) toast.success(r.message ?? "Foto quitada.");
                else toast.error(r.error);
              })
            }
          >
            Quitar
          </Button>
        )}
        <p className="w-full text-sm text-faint">PNG, JPG o WebP. Se recorta a 512 px.</p>
      </div>
    </div>
  );
}
