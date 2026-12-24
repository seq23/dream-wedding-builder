import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { landingBySlug } from '@/data/planner-landings';
import { PlannerLandingPage, landingMetadata } from '@/components/PlannerLandingPage';

const SLUG = 'nigerian-traditional-and-white-wedding';
export const metadata: Metadata = landingMetadata(SLUG);

// One numbered list a day, from what this page and its two linked sources already say (23 Dec 2026).
const DAYS = [
  {
    heading: 'Traditional wedding day, step by step',
    note: 'A general outline. Your families set the steps and their order.',
    steps: [
      'Ask both families which steps they expect and who speaks for each side.',
      'Yoruba: the introduction, where the groom’s family introduces itself and states its intention.',
      'Yoruba: the proposal letter and the acceptance letter.',
      'Get the bride’s family’s list early and note who is buying each item.',
      'The engagement, or traditional marriage: the groom’s family brings the items on the list.',
      'Igbo: the ceremony often called igba nkwu, “wine carrying”; the two families agree the bride price.'
    ]
  },
  {
    heading: 'White wedding day, step by step',
    note: 'The church or civil ceremony and the reception.',
    steps: [
      'Fix the date, the guest count and this day’s own budget line.',
      'Book the venue and the officiant.',
      'Ask the county clerk where you marry about the marriage license.',
      'Order attire, with fittings well apart from the traditional day’s.',
      'Send invitations that say whether they are for one day or both.',
      'Hold the ceremony, then the reception.'
    ]
  }
];

export default function Page() {
  const landing = landingBySlug(SLUG);
  if (!landing) notFound();
  return <PlannerLandingPage landing={landing}>
    {DAYS.map((day) => <section key={day.heading} data-testid="day-checklist" className="rounded-[12px] bg-white p-7 md:p-9">
      <h2 className="font-serif text-4xl">{day.heading}</h2>
      <p className="mt-3 text-sm leading-6 text-midnight-muted">{day.note}</p>
      <ol className="mt-5 list-decimal space-y-3 pl-6 text-base leading-7 text-charcoal/80">{day.steps.map((step) => <li key={step}>{step}</li>)}</ol>
    </section>)}
  </PlannerLandingPage>;
}
