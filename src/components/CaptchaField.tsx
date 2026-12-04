"use client";

import { useEffect, useRef, useState } from "react";

// Llave PÚBLICA del sitio (hCaptcha). El secreto vive solo en Supabase > Auth > Attack Protection.
export const HCAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_HCAPTCHA_SITE_KEY ?? "";
/** Si hay llave, el formulario debe esperar el token antes de enviarse. */
export const CAPTCHA_ENABLED = HCAPTCHA_SITE_KEY !== "";

const READY_CALLBACK = "__lotusHcaptchaReady";
const SCRIPT_SRC = `https://js.hcaptcha.com/1/api.js?render=explicit&onload=${READY_CALLBACK}&recaptchacompat=off&hl=es`;

interface HCaptchaApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    hcaptcha?: HCaptchaApi;
    [READY_CALLBACK]?: () => void;
  }
}

let scriptPromise: Promise<HCaptchaApi> | null = null;
function loadHcaptcha(): Promise<HCaptchaApi> {
  if (window.hcaptcha) return Promise.resolve(window.hcaptcha);
  scriptPromise ??= new Promise<HCaptchaApi>((resolve, reject) => {
    // hCaptcha pide renderizar solo desde el callback `onload`, cuando el SDK ya terminó de iniciarse.
    window[READY_CALLBACK] = () => (window.hcaptcha ? resolve(window.hcaptcha) : reject(new Error("hcaptcha")));
    const s = document.createElement("script");
    s.src = SCRIPT_SRC;
    s.async = true;
    s.defer = true;
    s.onerror = () => {
      scriptPromise = null; // permite reintentar al volver a montar
      reject(new Error("hcaptcha"));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/**
 * Widget de verificación anti-bots (hCaptcha). Escribe el token en un campo oculto `captchaToken` del formulario
 * y avisa con `onSolved` si hay un token válido. El token es de un solo uso: `resetSignal` debe cambiar
 * (p. ej. el estado devuelto por la Server Action) después de cada envío para pedir uno nuevo.
 */
export function CaptchaField({
  resetSignal,
  onSolved,
}: {
  resetSignal: unknown;
  onSolved: (ok: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const onSolvedRef = useRef(onSolved);
  const [token, setToken] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    onSolvedRef.current = onSolved;
  });

  useEffect(() => {
    if (!CAPTCHA_ENABLED) return;
    let cancelled = false;
    loadHcaptcha()
      .then((api) => {
        if (cancelled || !box.current) return;
        widgetId.current = api.render(box.current, {
          sitekey: HCAPTCHA_SITE_KEY,
          callback: (t: string) => {
            setToken(t);
            onSolvedRef.current(true);
          },
          "expired-callback": () => {
            setToken("");
            onSolvedRef.current(false);
          },
          "error-callback": () => {
            setToken("");
            onSolvedRef.current(false);
          },
        });
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
      if (widgetId.current && window.hcaptcha) window.hcaptcha.remove(widgetId.current);
      widgetId.current = null;
    };
  }, []);

  // Un token ya se gastó: pedir otro tras cada respuesta del servidor.
  useEffect(() => {
    if (widgetId.current && window.hcaptcha) {
      window.hcaptcha.reset(widgetId.current);
      setToken("");
      onSolvedRef.current(false);
    }
  }, [resetSignal]);

  if (!CAPTCHA_ENABLED) return null;
  return (
    <div className="mt-4">
      <div ref={box} className="min-h-[65px]" />
      <input type="hidden" name="captchaToken" value={token} readOnly />
      {loadFailed && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          No pudimos cargar la verificación. Revisa tu conexión o desactiva bloqueadores y recarga la página.
        </p>
      )}
    </div>
  );
}
