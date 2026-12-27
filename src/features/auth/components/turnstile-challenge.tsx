"use client";

import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { env } from "@/env";

type TurnstileRenderOptions = {
  sitekey: string;
  action: string;
  theme: "auto";
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
};

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
      remove: (widgetId: string) => void;
    };
  }
}

let scriptPromise: Promise<void> | undefined;

function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.onload = () => {
        resolve();
      };
      script.onerror = () => {
        script.remove();
        reject(new Error("Could not load Cloudflare Turnstile."));
      };
      document.head.appendChild(script);
    }).catch((error: unknown) => {
      scriptPromise = undefined;
      throw error;
    });
  }
  return scriptPromise;
}

export function TurnstileChallenge({
  action,
  onToken,
}: {
  action: string;
  onToken: (token: string | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const siteKey = env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  useEffect(() => {
    if (!siteKey) return;
    let active = true;

    void loadTurnstileScript()
      .then(() => {
        if (!active) return;
        if (!containerRef.current || !window.turnstile) {
          setLoadFailed(true);
          return;
        }
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: "auto",
          callback: (token) => {
            onToken(token);
          },
          "expired-callback": () => {
            onToken(null);
          },
          "error-callback": () => {
            onToken(null);
            setLoadFailed(true);
          },
        });
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });

    return () => {
      active = false;
      if (widgetIdRef.current) {
        window.turnstile?.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [action, onToken, reloadKey, siteKey]);

  if (!siteKey) {
    return (
      <Alert tone="warning">
        <AlertDescription>
          Password recovery is unavailable until the Turnstile site key is configured.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="grid gap-2">
      <div ref={containerRef} aria-label="Security check" />
      {loadFailed && (
        <div className="grid justify-items-start gap-1">
          <p role="alert" className="text-sm text-destructive">
            The security check could not load. Check your connection and try again.
          </p>
          <Button
            type="button"
            variant="link"
            className="h-auto p-0"
            onClick={() => {
              onToken(null);
              setLoadFailed(false);
              setReloadKey((key) => key + 1);
            }}
          >
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}
