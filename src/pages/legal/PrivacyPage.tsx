import { LegalPage, LegalSection } from './LegalPage';

/** DRAFT placeholder for the Privacy Policy; the owner replaces the text. */
export function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <LegalSection title="What we store">
        <p>[DRAFT] Your account email and a hashed password; the projects, uploaded scenes and recordings you create; and the audit entries of account actions (sign-in, password and email changes, deletion).</p>
        <p>[DRAFT] Cookies are used only to keep you signed in. There is no tracking or advertising.</p>
      </LegalSection>
      <LegalSection title="How long">
        <p>[DRAFT] Account data is kept until you delete the account. Recordings are removed after your retention period unless kept. Backups are rotated and expire after a few weeks.</p>
      </LegalSection>
      <LegalSection title="Deletion and export">
        <p>[DRAFT] From the Account page you can download a zip of your projects, scenes and recordings, and delete your account with everything in it.</p>
      </LegalSection>
      <LegalSection title="Who sees your data">
        <p>[DRAFT] Only you, the service administrator, and anyone you give a share link to. Share links can be set to expire or reset at any time.</p>
      </LegalSection>
      <LegalSection title="Contact">
        <p>[DRAFT] Privacy questions: contact the service owner at the address that will be added here.</p>
      </LegalSection>
    </LegalPage>
  );
}
