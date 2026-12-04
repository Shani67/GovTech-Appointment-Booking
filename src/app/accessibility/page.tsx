import type { Metadata } from "next";

export const metadata: Metadata = { title: "Accessibility statement" };

export default function AccessibilityPage() {
  return (
    <article className="max-w-2xl space-y-6">
      <h1 className="text-4xl font-bold">Accessibility statement</h1>
      <p>
        This statement applies to the Book an appointment demonstration service. We want as many
        people as possible to be able to use it. For example, you should be able to:
      </p>
      <ul className="list-disc space-y-1 pl-6">
        <li>zoom in up to 400% without the text spilling off the screen</li>
        <li>book, change and cancel using just a keyboard</li>
        <li>use the service with a screen reader such as NVDA, JAWS or VoiceOver</li>
        <li>use the service with JavaScript turned off</li>
        <li>change colours, contrast levels and fonts using your browser or device settings</li>
      </ul>

      <h2 className="text-2xl font-bold">Compliance status</h2>
      <p>
        The service is built to meet the Web Content Accessibility Guidelines (WCAG) version 2.2 AA
        standard. Every page is checked automatically with axe-core on each change.
      </p>

      <h2 className="text-2xl font-bold">How the service is designed</h2>
      <ul className="list-disc space-y-1 pl-6">
        <li>one question per page, and a check page before you book</li>
        <li>days are links and times are radio buttons, so no date picker is needed</li>
        <li>full and closed times are shown as unavailable, not hidden</li>
        <li>an error summary at the top of the page that links to each problem</li>
        <li>no time limit while you book</li>
      </ul>

      <h2 className="text-2xl font-bold">Known limitations</h2>
      <p>
        This is a portfolio project and has not had a manual audit by an accessibility specialist or
        testing with disabled users. Automated tools find only some types of problem.
      </p>
    </article>
  );
}
