import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

export default NextAuth(authConfig).auth;

export const config = {
  matcher: ["/settings/:path*", "/builder/:path*", "/builder", "/login", "/register"],
};
