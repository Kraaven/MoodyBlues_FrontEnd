import { Link } from 'react-router-dom';
import { Checkbox } from '../../ui/Checkbox';

/** The required "I agree" box of sign-up and invitation. The links open in a new tab so the form is not lost. */
export function TermsAgreement({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <Checkbox checked={checked} onChange={onChange} required>
      I agree to the{' '}
      <Link to="/terms" target="_blank" rel="noreferrer" className="text-accent hover:text-accent-hover">
        Terms of Service
      </Link>{' '}
      and{' '}
      <Link to="/privacy" target="_blank" rel="noreferrer" className="text-accent hover:text-accent-hover">
        Privacy Policy
      </Link>
      .
    </Checkbox>
  );
}

/** Small footer links for the shell and the signed-out pages. */
export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={className}>
      <Link to="/terms" className="text-fg-3 transition-colors hover:text-fg-2">
        Terms
      </Link>
      <span aria-hidden="true" className="mx-2 text-fg-3">
        ·
      </span>
      <Link to="/privacy" className="text-fg-3 transition-colors hover:text-fg-2">
        Privacy
      </Link>
    </nav>
  );
}
