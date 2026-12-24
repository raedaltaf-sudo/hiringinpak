"use client";
import messages from "@/messages/en.json";

export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  // Read directly: the translation provider may be what failed.
  const t = messages.errors;
  return (
    <main id="main" className="wrap grow py-16">
      <div className="mx-auto max-w-md">
        <h1 className="text-3xl">{t.title}</h1>
        <p className="mt-3">{t.body}</p>
        <button className="btn mt-6" onClick={retry}>{t.retry}</button>
      </div>
    </main>
  );
}
