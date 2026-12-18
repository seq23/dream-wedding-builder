import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { landingBySlug } from '@/data/planner-landings';
import { PlannerLandingPage, landingMetadata } from '@/components/PlannerLandingPage';
import { AlcoholCalculator } from '@/components/AlcoholCalculator';

const SLUG = 'wedding-alcohol-calculator';
export const metadata: Metadata = landingMetadata(SLUG);

export default function Page() {
  const landing = landingBySlug(SLUG);
  if (!landing) notFound();
  return <PlannerLandingPage landing={landing}><AlcoholCalculator /></PlannerLandingPage>;
}
