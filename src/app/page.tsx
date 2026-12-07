import { redirect } from "next/navigation";
import { getCurrentAuthContext } from "@/lib/auth";

export default async function HomePage() {
  const ctx = await getCurrentAuthContext();
  if (ctx) {
    redirect("/dashboard");
  }
  redirect("/login");
}
