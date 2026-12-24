export default function PasswordLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-[420px]">{children}</div>
    </main>
  );
}
