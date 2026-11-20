import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <div className="flex items-center justify-center min-h-[60vh] py-8">
      <div className="nb-box p-4 bg-[#FFFFFF]">
        <SignIn routing="path" path="/sign-in" />
      </div>
    </div>
  );
}
