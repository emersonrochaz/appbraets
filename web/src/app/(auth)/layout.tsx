export default function AuthLayout({ children }: LayoutProps<"/">) {
  return <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col gap-6 px-5 py-10">{children}</main>;
}
