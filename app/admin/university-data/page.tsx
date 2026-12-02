import { requireAdmin } from "@/lib/auth";
import UniversityDataClient from "@/components/ukData/UniversityDataClient";

export default async function UniversityDataPage() {
  await requireAdmin();
  return <UniversityDataClient />;
}
