import Link from 'next/link';
import { JsonLd } from '@/components/seo/JsonLd';
import { FREE_TASK_COUNT } from '@/components/FullPlanCard';
import { SiteLink } from '@/components/SiteLink';
import { FULL_PLAN_PRICE_USD } from '@/lib/app-price';
import { productById } from '@/lib/products';
import { PARENT_HOST, hrefFrom } from '@/lib/site-config';

// What the free planner does, what needs no account and what costs money, under the planner itself.
// Every line here is a claim about our own code: the FAQ schema is built from the same words she reads.

const PAID_FILES = ['checklist-pdf', 'budget-spreadsheet', 'seating-chart-maker', 'operations-suite'];

export const FREE_PLANNER_FAQS = [
  { question: 'Do I need an account to use the free wedding planner?', answer: 'No. You can see and use your plan with no account and no email. We ask for your email once if you want the printable copy.' },
  { question: 'Is it really free?', answer: `Yes. Your dated tasks, your budget split and the questions for vendors cost $0. The paid files and the app’s $${FULL_PLAN_PRICE_USD} full plan are extra, and your free plan keeps working without them.` },
  { question: 'Will my plan be there on another phone?', answer: 'No. It is saved in the browser you used, on that device. Print a copy, or add the dates to your calendar, before you clear your browser.' },
  { question: 'Does it keep a guest list or take RSVPs?', answer: 'It plans from your guest count, so you never need to type a guest’s name. It has no guest list, RSVPs, wedding website, registry or invitations. Our Seating Chart Maker is a separate paid file with a guest list you fill in yourself; it collects no RSVPs.' }
];

export function FreePlannerFacts() {
  const files = PAID_FILES.map((id) => productById(id)).filter((file) => file !== undefined);
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FREE_PLANNER_FAQS.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } }))
  };
  return <div className="grid gap-5" data-testid="free-planner-facts">
    <section className="rounded-[12px] border border-charcoal/10 bg-white p-5">
      <h2 className="font-serif text-3xl">What is free, and what costs money</h2>

      <h3 className="mt-4 font-bold">Free here, no account, no email</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-base leading-7 text-charcoal/80">
        <li>{FREE_TASK_COUNT} core tasks dated back from your wedding day. Tick them off and add your own.</li>
        <li>A calendar file with the tasks you have not ticked, for your phone or computer.</li>
        <li>Your budget number split across the wedding, planned around your guest count.</li>
        <li>Kinds of venue to consider, questions to ask vendors, and ideas to borrow.</li>
        <li>Your plan stays saved in this browser, so there is no login.</li>
      </ul>

      <h3 className="mt-4 font-bold">Free, but it asks for your email once</h3>
      <p className="mt-2 text-base leading-7 text-charcoal/80">The printable copy of your plan.</p>

      <h3 className="mt-4 font-bold">Costs money, only if you want it</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-base leading-7 text-charcoal/80">
        <li>The full plan in <Link href="/app" className="underline underline-offset-4">our app</Link>: ${FULL_PLAN_PRICE_USD} once for one wedding, no subscription.</li>
        {files.map((file) => <li key={file.id}><SiteLink href={hrefFrom(PARENT_HOST, file.route)} className="underline underline-offset-4">{file.name}</SiteLink>: ${file.price} once.</li>)}
        <li><Link href="/shop" className="underline underline-offset-4">All paid planning files</Link>.</li>
      </ul>

      <h3 className="mt-4 font-bold">The optional written answer</h3>
      <p className="mt-2 text-base leading-7 text-charcoal/80">The four steps at the top send what you type to a free AI model, which may use it to improve its products; the page says so before you press Continue. To skip that, choose “Just give me my plan”.</p>
    </section>

    <section className="rounded-[12px] border border-charcoal/10 bg-white p-5" data-testid="free-planner-faq">
      <h2 className="font-serif text-3xl">Questions</h2>
      <dl className="mt-3 space-y-4">{FREE_PLANNER_FAQS.map((item) => <div key={item.question}><dt className="font-bold">{item.question}</dt><dd className="mt-1 text-base leading-7 text-charcoal/80">{item.answer}</dd></div>)}</dl>
      <p className="mt-4 text-base leading-7">Need a guest list or a wedding website? <SiteLink href={hrefFrom(PARENT_HOST, '/the-knot-alternative')} data-testid="free-planner-alternatives" className="underline underline-offset-4">Compare The Knot, Zola, Joy and WeddingWire</SiteLink>.</p>
    </section>
    <JsonLd data={[faq]} />
  </div>;
}
