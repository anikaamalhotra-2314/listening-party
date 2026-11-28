import './HostHome.css'
import './HostRoom.css'

// Shown when someone opens a party link, /host or /join without being logged in.
// Logging in brings them straight back to `loginUrl`'s returnTo page.
export default function LoginPrompt(props: { invited: boolean; loginUrl: string; onHome: () => void }) {
  return (
    <div className="party">
      <header className="party-header">
        <button className="party-logo" onClick={props.onHome} aria-label="Go to the home page">
          <span className="party-logo-mark" aria-hidden="true" />
          LISTENINGHOURS
        </button>
      </header>

      <main className="party-center">
        <h1 className="party-center-title">{props.invited ? 'YOU’RE INVITED' : 'LOG IN TO CONTINUE'}</h1>
        <p className="party-center-sub">
          {props.invited
            ? 'someone invited you to a listening party. log in with spotify to join.'
            : 'listening parties play through spotify, so log in first.'}
        </p>
        <a className="party-cta party-center-cta" href={props.loginUrl}>
          log in with spotify →
        </a>
        <p className="party-note">listening needs spotify premium.</p>
      </main>
    </div>
  )
}
