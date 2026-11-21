import { SignIn } from "@clerk/nextjs";
import { Suspense } from "react";

export default function SignInPage() {
  return (
    <div className="flex items-center justify-center min-h-[60vh] py-8">
      <div className="nb-box p-4 bg-[#FFFFFF]">
        <Suspense fallback={<div className="p-4 text-center font-mono text-sm">Memuat form login...</div>}>
          <SignIn routing="path" path="/sign-in" />
        </Suspense>
      </div>
    </div>
  );
}
