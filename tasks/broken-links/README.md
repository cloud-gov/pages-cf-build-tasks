# **Broken Link Report Proof of Concept**

This directory contains a proof of concept for running Linkinator as an independent Pages build task and producing structured broken-link report data.

The POC demonstrates:

* Crawling a deployed-style site from a single target URL.  
* Checking internal and external links.  
* Checking linked images and downloadable files.  
* Handling working redirects.  
* Retaining every source occurrence when multiple pages reference the same broken destination.  
* Distinguishing confirmed broken links from destinations that could not be verified.  
* Excluding individual URLs and entire domains/origins from checking.  
* Producing a normalized broken-links.json report artifact.  
* Running the scanner through the Pages build-task Docker packaging and BuildTask.handler() contract.  
* Rendering the normalized artifact in a lightweight web-report prototype.

The fixture and report UI are POC/test scaffolding. Production report presentation and configuration are expected to be handled through Pages Core.

## **Prerequisites**

The POC requires:

* Docker  
* Node.js/npm for running the fixture server  
* Python 3 for viewing the static report prototype

Commands below assume they are run from the pages-cf-build-tasks repository unless otherwise noted.

## **1\. Install fixture dependencies**

Change to the broken-links reporter directory:

cd tasks/broken-links/reporter

npm install

## **2\. Start the fixture servers**

From the reporter directory:

npm run fixture

Keep this terminal running while performing the scan.

The fixture starts multiple local origins used to exercise the scanner:

* Port 4173: primary site recursively crawled by Linkinator.  
* Port 4174: simulated external destinations.  
* Port 4175: simulated excluded external origin.

The fixture contains controlled examples of:

* Working internal and external links.  
* Broken internal and external links.  
* A missing image.  
* A missing PDF.  
* A working redirect.  
* A shared broken destination referenced from multiple pages.  
* An external destination that exceeds the scan timeout.  
* A specifically excluded URL.  
* An excluded external origin.

## **3\. Build the broken-links task image**

Return to the repository root:

cd ../../..

Load the task's base-image configuration:

set \-a

source tasks/broken-links/.env

set \+a

Build the same task structure used by the Pages build-task Dockerfile:

docker build \\

  \--build-arg BASE\_IMAGE="\$BASE\_IMAGE" \\

  \--build-arg TASK\_FOLDER=tasks/broken-links/ \\

  \--build-arg BUILD\_ENV=LOCAL \\

  \-t pages-broken-links-task-poc \\

  .

A successful build demonstrates that the broken-links task can be packaged using the existing Pages build-task Docker mechanism.

## **4\. Create a local report output directory**

From the repository root:

mkdir \-p poc-output

This directory is bind-mounted to /build-task/output so the generated report survives after the temporary Docker container exits.

## **5\. Run the packaged task handler**

Keep the fixture server running, then execute:

docker run \--rm \\

  \--entrypoint python \\

  \-e PYTHONPATH=/build-task \\

  \-e NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt \\

  \-v "\$(pwd)/poc-output:/build-task/output" \\

  pages-broken-links-task-poc \\

  \-c "

from lib.definition import BuildTask

task \= BuildTask()

task.args \= {

	'target': '[http\://host.docker.internal:4173](http://host.docker.internal:4173/)',

	'buildid': 'poc-build',

	'owner': 'poc-owner',

	'repository': 'poc-repository',

	'config': '{}',

}

result \= task.handler()

print('BUILD TASK RESULT:', result)

"

host.docker.internal allows the task running inside Docker to access the fixture running on the host machine.

A successful execution should finish with a task result similar to:

{

  'artifact': '/build-task/output',

  'message': None,

  'count': 0

}

The count value is intentionally not finalized by this POC. Production implementation will need to define whether the task summary count represents unique broken destinations or affected occurrences.

## **6\. Inspect the generated artifact**

The packaged scanner writes:

poc-output/broken-links.json

For the current fixture, the normalized report should show:

* **5 confirmed broken destinations**  
* **6 broken-link occurrences**  
* **1 unverified destination**  
* **1 unverified occurrence**

The shared broken destination should appear once with two source occurrences underneath it.

The timeout destination should appear under unverifiedLinks rather than brokenLinks.

### **Verify exclusions**

While running the scan, inspect the fixture-server terminal.

The specifically excluded URL and the destinations belonging to the excluded origin should not receive HTTP requests.

They should also be absent from:

poc-output/broken-links.json

This demonstrates that exclusions prevent requests rather than merely suppressing findings after validation.

### **Verify external crawl boundaries**

The simulated working external page contains another link specifically intended to detect unintended external recursion.

The external fixture should receive a request for the linked external page, but it should not receive a request for:

/should-not-be-crawled.html

This demonstrates that outbound destinations can be validated without recursively crawling external sites.

### **Verify shared destination behavior**

The fixture contains two source pages linking to the same missing destination.

The generated report should contain one destination with two occurrences:

/shared-missing.html

  ├── /page-a.html

  └── /page-b.html

The fixture-server log should show only one HTTP request for the shared missing destination.

This demonstrates that destination validation can be deduplicated without losing the individual source pages that customers need to correct.

## **7\. Runtime and incomplete-result behavior**

The generated artifact includes scan metadata such as:

scan.startedAt

scan.completedAt

scan.durationMs

scan.configuration.concurrency

scan.configuration.timeoutMs

scan.results

The POC intentionally uses:

concurrency: 1

timeout: 5000 ms

These settings prioritize deterministic POC behavior rather than throughput and should not be treated as proposed production defaults.

The fixture includes an external destination that responds more slowly than the configured timeout. The expected behavior is:

1. The request times out.  
2. The destination is classified as UNVERIFIED.  
3. Other findings remain available.  
4. The overall scan completes successfully.

This demonstrates that an unverifiable destination does not prevent the report from returning useful partial results.

Production concurrency, retries, crawl-size limits, and overall task limits should be established using representative Pages sites.

## **8\. View the web-report prototype**

The static report prototype consumes the normalized broken-links.json artifact directly.

Copy the generated artifact into the report prototype directory if necessary:

cp poc-output/broken-links.json path/to/poc-report/broken-links.json

Change to that directory and start a static HTTP server:

cd path/to/poc-report

python3 \-m http.server 8080

Open:

[http\://localhost:8080](http://localhost:8080/)

The prototype should show:

* Scan completion information.  
* Broken-destination and occurrence counts.  
* Confirmed broken destinations.  
* Every affected source page for each destination.  
* Link text where available.  
* Unverified destinations separately from confirmed broken links.  
* The reason an unverified destination could not be checked.

The static page is a presentation prototype only. Production report retrieval and rendering are expected to use the existing Pages Core report lifecycle.

## **POC architecture**

Fixture site

	↓

Packaged broken-links BuildTask

	↓

Linkinator crawl and validation

	↓

Pages-specific normalization

	↓

broken-links.json

	↓

Static report prototype

The intended production architecture replaces the fixture and static presentation layers while retaining the task/report boundary:

Deployed Pages site

	↓

broken-links cf\_task

	↓

Linkinator

	↓

Pages-specific normalization

	↓

broken-links.json

	↓

existing artifact/report lifecycle

	↓

Pages Core report UI

## **What this POC does not implement**

The following are intentionally deferred to production implementation:

* Pages Core task-type registration.  
* Production deployment of the broken-links CF task.  
* Scheduled and on-demand task orchestration.  
* Site-specific exclusion configuration UI.  
* Production scan limits and concurrency tuning.  
* S3 artifact retrieval by the report UI.  
* Production Pages report components.  
* Final task count semantics.

These are integration and productization concerns rather than prerequisites for demonstrating scanner and report feasibility.

## Local Docker settings
Include this to mitigate Zscaler issues blocking nodejs

include --build-arg BUILD_ENV="LOCAL" when running docker
ARG BUILD_ENV

COPY ./Zscaler_Root_CA.pem /usr/local/share/ca-certificates/zscaler.crt

RUN if [ "$BUILD_ENV" = "LOCAL" ] ; then update-ca-certificates ; fi
