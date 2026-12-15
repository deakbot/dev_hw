import { PageHeader } from "@/components/PageHeader";

export function PlaceholderPage({ title, text }: { title: string; text: string }) {
  return (
    <>
      <PageHeader title={title} sub={text} />
      <div className="border border-dashed p-12 text-center text-sm text-muted-foreground">Folgt.</div>
    </>
  );
}
