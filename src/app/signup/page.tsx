import type { Metadata } from "next";
import AuthForm from "@/components/AuthForm";
import { signup, signInWithGoogle } from "@/lib/auth/actions";
import { STATIC_TITLES } from "@/lib/metadata/titles";

export const metadata: Metadata = { title: STATIC_TITLES.signup };

export default function SignupPage() {
  return (
    <AuthForm
      action={signup}
      title="Create your account"
      submitLabel="Sign up"
      altText="Already have an account?"
      altHref="/login"
      altLinkLabel="Log in"
      oauthAction={signInWithGoogle}
      nameField
    />
  );
}
