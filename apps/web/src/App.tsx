import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { getCurrentUser, logout, type CurrentUser } from './features/auth/auth'
import LoginForm from './features/auth/LoginForm'
import InviteBetaTester from './features/auth/InviteBetaTester'
import PasswordSetup from './features/auth/PasswordSetup'
import { readInvitation } from './features/auth/invitations'
import './features/auth/Invitations.css'
import './App.css'
import LessonSelectionPage from './features/practice/Lessons/LessonSelectionPage'
import PracticePage from './features/practice/PracticePage'
import { PracticeActivity, createPracticeCounter } from './features/practice/practiceActivity'
import PracticeSummary from './features/practice/PracticeSummary'
import { useDesktopLayout } from './features/practice/useDesktopLayout'
import type { AccountAction } from './features/practice/MobileMenu'
import type { Passage } from './features/practice/passage'
import type { PracticeSession, SoundFocus } from './features/practice/Lessons/practiceSession'

const uploadsConfigured = import.meta.env.DEV || import.meta.env.VITE_ENABLE_UPLOAD === 'true'

const guestKey = 'accentsteps.guest'

function readGuestMode() {
	try {
		return uploadsConfigured && sessionStorage.getItem(guestKey) === '1'
	} catch {
		return false
	}
}

export default function App() {
	const [practice, setPractice] = useState<{ id: number; target?: SoundFocus }>()
	const [session, setSession] = useState<PracticeSession>()
	const [recapHidden, setRecapHidden] = useState(false)
	const [selectedDifficulty, setSelectedDifficulty] = useState<Passage['difficulty'] | null>(null)
	const [user, setUser] = useState<CurrentUser | null>()
	const [authError, setAuthError] = useState('')
	const [signingOut, setSigningOut] = useState(false)
	const [invitation, setInvitation] = useState(() => readInvitation(window.location.hash))
	const [signInEmail, setSignInEmail] = useState('')
	const [guestMode, setGuest] = useState(readGuestMode)
	const wide = useDesktopLayout()
	const lessonsScrollY = useRef(0)

	const uploadsEnabled = uploadsConfigured && !guestMode && !signingOut &&
		(user?.isAdmin === true || user?.isBetaTester === true)
	const countPractice = useMemo(() =>
		uploadsEnabled && user?.isBetaTester && !user.isAdmin ? createPracticeCounter() : null,
		[uploadsEnabled, user])

	useEffect(() => {
		function openInvitation() {
			const invite = readInvitation(window.location.hash)
			if (!invite) return
			setInvitation(invite)
		}

		if (invitation) window.history.replaceState(null, '', window.location.pathname + window.location.search)
		window.addEventListener('hashchange', openInvitation)
		return () => window.removeEventListener('hashchange', openInvitation)
	}, [invitation])

	useEffect(() => {
		if (!uploadsConfigured) return

		let active = true
		getCurrentUser()
			.then(current => {
				if (active) setUser(current)
			})
			.catch(() => {
				if (active) setAuthError('Couldn’t check your session. Refresh to retry.')
			})

		return () => { active = false }
	}, [])

	// Only explicit navigation changes this preference. A late /auth/me must
	// never opt a guest into sending their next recording for assessment.
	function setGuestMode(enabled: boolean) {
		setSession(undefined)
		setRecapHidden(false)
		setGuest(enabled)
		try {
			if (enabled) sessionStorage.setItem(guestKey, '1')
			else sessionStorage.removeItem(guestKey)
		} catch {
			// Storage may be disabled. Keep local practice available in memory.
		}
	}

	async function signOut() {
		setSigningOut(true)
		setAuthError('')
		try {
			await logout()
			setUser(null)
			setGuestMode(false)
		} catch {
			setAuthError('Couldn’t sign out. Please try again.')
		} finally {
			setSigningOut(false)
		}
	}

	function handleStartPractice(id: number, target?: SoundFocus) {
		lessonsScrollY.current = window.scrollY
		setPractice({ id, target })
	}

	function returnToLessons(result?: PracticeSession) {
		// Bring a new recap into view. Simply browsing restores the previous scroll and dismissal.
		if (result && result !== session) {
			setSession(result)
			setRecapHidden(false)
			lessonsScrollY.current = 0
		}
		setPractice(undefined)
	}

	useLayoutEffect(() => {
		window.scrollTo(0, practice ? 0 : lessonsScrollY.current)
	}, [practice])

	if (invitation) {
		return (
			<PasswordSetup
				key={invitation.token}
				invite={invitation}
				signedIn={!!user}
				checkingSession={uploadsConfigured && user === undefined && !authError}
				sessionError={user === undefined ? authError : ''}
				onLogin={current => {
					setInvitation(null)
					setPractice(undefined)
					setSignInEmail('')
					setAuthError('')
					setGuestMode(false)
					setUser(current)
					lessonsScrollY.current = 0
					window.scrollTo(0, 0)
				}}
				onDone={email => {
					setInvitation(null)
					setPractice(undefined)
					setSignInEmail(email)
					setGuestMode(!email && (guestMode || !user))
				}}
			/>
		)
	}

	if (uploadsConfigured && !guestMode && !user) {
		return <LoginForm
			initialEmail={signInEmail}
			checkingSession={user === undefined && !authError}
			sessionError={authError}
			onLogin={current => {
				setSignInEmail('')
				setAuthError('')
				setGuestMode(false)
				setUser(current)
				window.scrollTo(0, 0)
			}}
			onBrowse={() => {
				setGuestMode(true)
				window.scrollTo(0, 0)
			}}
		/>
	}

	function leaveGuestMode() {
		setPractice(undefined)
		setGuestMode(false)
		lessonsScrollY.current = 0
		window.scrollTo(0, 0)
	}

	const guestLabel = user ? "Continue to account" : "Sign in"
	const account: AccountAction | undefined = uploadsConfigured && guestMode
		? { label: guestLabel, run: leaveGuestMode }
		: user && !signingOut
			? { label: "Sign out", run: () => { setPractice(undefined); void signOut() } }
			: undefined

	return practice
		? (
			<PracticeActivity.Provider value={countPractice}>
				<PracticePage
					key={practice.id}
					initialPassageId={practice.id}
					initialTarget={practice.target}
					session={session}
					selectedDifficulty={selectedDifficulty}
					account={account}
					uploadsEnabled={uploadsEnabled}
					onBack={returnToLessons}
				/>
			</PracticeActivity.Provider>
		)
		: (
			<LessonSelectionPage
				account={account}
				selectedDifficulty={selectedDifficulty}
				onDifficultyChange={setSelectedDifficulty}
				onStartPractice={handleStartPractice}
				session={session}
				recapHidden={recapHidden}
				onRecapHidden={setRecapHidden}
			>
				{authError && <p role="alert">{authError}</p>}
				{uploadsConfigured && guestMode && (
					<div className="account-bar guest-account">
						<p>Guest practice: recordings stay in your browser.</p>
						{wide && <button type="button" onClick={leaveGuestMode}>{guestLabel}</button>}
					</div>
				)}
				{user && !guestMode && (
					<div className="account-bar">
						<span role="status">{user.email ? `Signed in as ${user.email}` : 'Signed in'}</span>{' '}
						{wide && <button type="button" onClick={signOut} disabled={signingOut}>
							{signingOut ? 'Signing out…' : 'Sign out'}
						</button>}
						{user.isAdmin && !signingOut && <PracticeSummary />}
						{user.isAdmin && !signingOut && <InviteBetaTester />}
						{countPractice && (
							<p className="practice-notice">
								Daily counts on your beta account cover recording starts and completions, local and guided retakes,
								checks, example plays and comparisons offered and played. These counts contain no audio.
							</p>
						)}
					</div>
				)}
			</LessonSelectionPage>
		)
}
