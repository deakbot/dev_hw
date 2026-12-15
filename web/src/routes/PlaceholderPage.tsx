export function PlaceholderPage({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-xl">{title}</h1>
      <p className="mt-2 text-sm text-muted">{text}</p>
    </div>
  );
}
