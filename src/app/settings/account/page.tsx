import { UserCog } from "lucide-react";
import { AccountForms } from "@/components/settings/account-forms";

export default function AccountPage() {
  return (
    <div className="space-y-8">
      <div className="animate-fade-up flex items-start gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-500/10 bg-gradient-to-br from-sky-500/20 to-blue-500/20">
          <UserCog className="h-6 w-6 text-sky-600 dark:text-sky-400" />
        </div>
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">Account</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">
            Your name, public address and how you sign in.
          </p>
        </div>
      </div>
      <AccountForms />
    </div>
  );
}
