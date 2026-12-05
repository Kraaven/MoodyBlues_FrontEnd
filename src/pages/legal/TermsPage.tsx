import { LegalPage, LegalSection } from './LegalPage';

/** DRAFT placeholder for the Terms of Service; the owner replaces the text. */
export function TermsPage() {
  return (
    <LegalPage title="Terms of Service">
      <LegalSection title="What we store">
        <p>[DRAFT] To run MoodyBlues for you we store your account email, the projects you create, the scenes you upload, and the recordings (sessions) your game sends.</p>
      </LegalSection>
      <LegalSection title="How long">
        <p>[DRAFT] Your data is kept while your account exists. Recordings are deleted automatically after the retention period of your account, unless you mark them as kept. Shared links can expire.</p>
      </LegalSection>
      <LegalSection title="Deletion and export">
        <p>[DRAFT] You can export all your data and delete your account at any time from the Account page. Deleting removes your projects, scenes, recordings and files.</p>
      </LegalSection>
      <LegalSection title="Acceptable use">
        <p>[DRAFT] Do not upload content you have no right to use, and do not try to disrupt the service or other people&rsquo;s data. Accounts that do may be suspended.</p>
      </LegalSection>
      <LegalSection title="Contact">
        <p>[DRAFT] Questions about these terms: contact the service owner at the address that will be added here.</p>
      </LegalSection>
    </LegalPage>
  );
}
