import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";

export default function SignUpPage() {
  return (
    <div className="flex items-center justify-center min-h-[60vh] py-8">
      <Suspense fallback={<div className="nb-box p-6 text-center font-mono text-sm">Memuat form pendaftaran...</div>}>
        <SignUp routing="path" path="/sign-up" />
      </Suspense>
    </div>
  );
}
