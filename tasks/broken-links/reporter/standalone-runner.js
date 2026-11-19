import { LinkChecker } from 'linkinator';

const targets = [
  'https://www.restorethegulf.gov/~assets/documents/annual_performance_plan_fy2021-508.pdf',
  'https://www.restorethegulf.gov/~assets/documents/final_afr_fy19_111819_vt_kjh.pdf',
  'https://www.restorethegulf.gov/~assets/fy25_annual_report_to_congress_20260415_508.pdf',
];

const checker = new LinkChecker();

for (let iteration = 1; iteration <= 5; iteration++) {
  console.log(`\nIteration ${iteration}`);

  const result = await checker.check({
    path: targets,
    recurse: false,
    concurrency: 4,
    timeout: 15000,
    retry: false,
    retryErrors: false,
  });

  for (const link of result.links) {
    console.log({
      url: link.url,
      status: link.status,
      state: link.state,
      error: link.failureDetails?.[0]?.message,
      cause: link.failureDetails?.[0]?.cause?.code,
    });
  }
}
