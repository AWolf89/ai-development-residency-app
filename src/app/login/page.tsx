import type { Metadata } from "next";
import AuthForm from "@/components/AuthForm";
import { login } from "@/lib/auth/actions";
import { STATIC_TITLES } from "@/lib/metadata/titles";

export const metadata: Metadata = { title: STATIC_TITLES.login };

export default function LoginPage() {
  return (
    <AuthForm
      action={login}
      title="Log in"
      submitLabel="Log in"
      altText="Need an account?"
      altHref="/signup"
      altLinkLabel="Sign up"
    />
  );
}
