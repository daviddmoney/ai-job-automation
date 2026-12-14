"use client";

import { useEffect, useState } from "react";

export default function OtpCountdown({
  expiresAt,
  label,
  expiredMessage
}: {
  expiresAt: number | null;
  label: string;
  expiredMessage: string;
}) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (expiresAt === null) return;

    const updateNow = () => {
      const currentTime = Date.now();
      setNow(currentTime);
      if (currentTime >= expiresAt) window.clearInterval(interval);
    };
    const interval = window.setInterval(updateNow, 1000);
    updateNow();

    return () => window.clearInterval(interval);
  }, [expiresAt]);

  if (expiresAt === null) return null;

  if (now === null) {
    return (
      <p role="timer" aria-live="off" style={{ margin: "8px 0 0", color: "var(--muted)", fontSize: 13 }}>
        {label} …
      </p>
    );
  }

  const secondsRemaining = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const minutes = Math.floor(secondsRemaining / 60).toString().padStart(2, "0");
  const seconds = (secondsRemaining % 60).toString().padStart(2, "0");

  return (
    <p role="timer" aria-live="off" style={{ margin: "8px 0 0", color: "var(--muted)", fontSize: 13 }}>
      {secondsRemaining > 0 ? `${label} ${minutes}:${seconds}` : expiredMessage}
    </p>
  );
}