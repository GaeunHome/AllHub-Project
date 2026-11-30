import { ResetPasswordPage } from "@/core/auth/reset-password-page";

export default function Page({ searchParams }: PageProps<"/reset-password">) {
  return <ResetPasswordPage searchParams={searchParams} />;
}
