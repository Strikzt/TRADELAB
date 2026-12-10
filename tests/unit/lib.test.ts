import { describe, expect, it } from "vitest";
import { safeNext, isValidTimeZone } from "@/lib/validation/common";
import { formatTimeIn, tzOffsetMinutes, zonedToUtc } from "@/lib/time";
import { utcOffsetLabel } from "@/lib/format";

describe("safeNext (evita redirecciones abiertas)", () => {
  it("acepta rutas internas", () => {
    expect(safeNext("/configuracion/cuentas")).toBe("/configuracion/cuentas");
    expect(safeNext("/grupo?x=1")).toBe("/grupo?x=1");
  });
  it("rechaza URLs externas o vacías", () => {
    expect(safeNext("https://malicioso.com")).toBe("/");
    expect(safeNext("//malicioso.com")).toBe("/");
    expect(safeNext("/\\malicioso.com")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});

describe("zonas horarias", () => {
  it("valida nombres IANA", () => {
    expect(isValidTimeZone("America/Montevideo")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
  });

  it("Montevideo no tiene horario de verano; Nueva York sí", () => {
    expect(tzOffsetMinutes("America/Montevideo", new Date("2026-01-15T12:00:00Z"))).toBe(-180);
    expect(tzOffsetMinutes("America/Montevideo", new Date("2026-07-15T12:00:00Z"))).toBe(-180);
    expect(tzOffsetMinutes("America/New_York", new Date("2026-01-15T12:00:00Z"))).toBe(-300);
    expect(tzOffsetMinutes("America/New_York", new Date("2026-07-15T12:00:00Z"))).toBe(-240);
  });

  it("la apertura de NY (09:30) cae a distinta hora de Montevideo según la época del año", () => {
    const winter = zonedToUtc("2026-01-15", "09:30", "America/New_York");
    const summer = zonedToUtc("2026-07-15", "09:30", "America/New_York");
    expect(winter.toISOString()).toBe("2026-01-15T14:30:00.000Z");
    expect(summer.toISOString()).toBe("2026-07-15T13:30:00.000Z");
    expect(formatTimeIn(winter, "America/Montevideo")).toBe("11:30");
    expect(formatTimeIn(summer, "America/Montevideo")).toBe("10:30");
  });

  it("resuelve bien los días de cambio de horario", () => {
    // 8 de marzo de 2026: EE.UU. adelanta el reloj a las 02:00
    expect(zonedToUtc("2026-03-08", "08:00", "America/New_York").toISOString()).toBe("2026-03-08T12:00:00.000Z");
    // 1 de noviembre de 2026: vuelve a hora estándar
    expect(zonedToUtc("2026-11-01", "08:00", "America/New_York").toISOString()).toBe("2026-11-01T13:00:00.000Z");
  });

  it("muestra la diferencia con UTC", () => {
    expect(utcOffsetLabel("America/Montevideo", new Date("2026-01-15T12:00:00Z"))).toBe("UTC−3");
  });
});
