import { Suspense } from "react";
import QuickLeadForm from "@/components/leads/QuickLeadForm";

export default function NewLeadPage() {
  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-[28px] sm:text-[30px] leading-tight font-extrabold tracking-tight text-[#14162B]">Add New Lead</h1>
        <p className="text-gray-500 text-sm mt-1">Capture a new lead — select the type to get started</p>
      </div>
      <Suspense>
        <QuickLeadForm />
      </Suspense>
    </div>
  );
}
