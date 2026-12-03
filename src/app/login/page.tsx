import type { Metadata } from "next";
import AuthForm from "@/components/AuthForm";
import { login, signInWithGoogle } from "@/lib/auth/actions";
import { authErrorMessage, authNoticeMessage } from "@/lib/auth/messages";
import { STATIC_TITLES } from "@/lib/metadata/titles";

export const metadata: Metadata = { title: STATIC_TITLES.login };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { error, notice } = await searchParams;

  return (
    <AuthForm
      action={login}
      title="Log in"
      submitLabel="Log in"
      altText="Need an account?"
      altHref="/signup"
      altLinkLabel="Sign up"
      forgotHref="/forgot-password"
      oauthAction={signInWithGoogle}
      initialError={authErrorMessage(error)}
      initialNotice={authNoticeMessage(notice)}
    />
  );
}
