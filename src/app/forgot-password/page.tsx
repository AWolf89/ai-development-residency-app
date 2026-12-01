import type { Metadata } from "next";
import { STATIC_TITLES } from "@/lib/metadata/titles";
import ForgotPasswordForm from "./ForgotPasswordForm";

export const metadata: Metadata = { title: STATIC_TITLES.forgotPassword };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
