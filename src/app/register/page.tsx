import RegisterForm from "./RegisterForm";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;
  return <RegisterForm initialEmail={typeof email === "string" ? email.slice(0, 254) : ""} />;
}
