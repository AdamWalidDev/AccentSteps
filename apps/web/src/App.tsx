import { useLanguage } from './language'
import { isolate } from './locale'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { getCurrentUser, logout, type CurrentUser } from './features/auth/auth'
import LoginForm from './features/auth/LoginForm'
import InviteBetaTester from './features/auth/InviteBetaTester'
import PasswordSetup from './features/auth/PasswordSetup'
import { readInvitation } from './features/auth/invitations'
import './features/auth/Invitations.css'
import './App.css'
import LessonSelectionPage from './features/practice/Lessons/LessonSelectionPage'
import PipHome from './features/practice/Pip/PipHome'
import DailyPractice from './features/practice/Pip/DailyPractice'
import { useDailyPractice } from './features/practice/Pip/useDailyPractice'
import PracticePage from './features/practice/PracticePage'
import { PracticeActivity, createPracticeCounter } from './features/practice/practiceActivity'
import PracticeSummary from './features/practice/PracticeSummary'
import { useDesktopLayout } from './features/practice/useDesktopLayout'
import type { AccountAction } from './features/practice/MobileMenu'
import type { Passage } from './features/practice/passage'
import { usePracticeNavigation } from './features/practice/usePracticeNavigation'
import { isTrialLink, withoutTrial } from './features/practice/trialLink'
import type { PracticeSession } from './features/practice/Lessons/practiceSession'

const uploadsConfigured = import.meta.env.DEV || import.meta.env.VITE_ENABLE_UPLOAD === 'true'

const trialLink = uploadsConfigured && isTrialLink(new URL(location.href))
const guestKey = 'accentsteps.guest'

function readGuestMode() {
	try {
		return uploadsConfigured && sessionStorage.getItem(guestKey) === '1'
	} catch {
		return false
	}
}

export default function App() {
	const [user, setUser] = useState<CurrentUser | null>()
	const { t } = useLanguage()
	const [error, setAuthError] = useState<"session" | "signOut" | "">("")
	const authError = error === "session"
		? t("Couldn’t check your session. Refresh to retry.", "تعذّر التحقق من جلستك. حدّث الصفحة للمحاولة مجددًا.")
		: error === "signOut" ? t("Couldn’t sign out. Please try again.", "تعذّر تسجيل الخروج. حاول مرة أخرى.") : ""
	const [signingOut, setSigningOut] = useState(false)
	const [invitation, setInvitation] = useState(() => readInvitation(window.location.hash))
	const [signInEmail, setSignInEmail] = useState('')
	const [guestMode, setGuest] = useState(() => trialLink || readGuestMode())
	const [trial, setTrial] = useState(trialLink)
	const wide = useDesktopLayout()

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
				if (active) setAuthError("session")
			})

		return () => { active = false }
	}, [])

	// Only explicit navigation changes this preference. A late /auth/me must
	// never opt a guest into sending their next recording for assessment.
	function setGuestMode(enabled: boolean) {
		setGuest(enabled)
		if (!enabled) {
			setTrial(false)
			history.replaceState(history.state, "", withoutTrial(new URL(location.href)))
		}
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
			setAuthError("signOut")
		} finally {
			setSigningOut(false)
		}
	}

	function startTrial() {
		setGuestMode(true)
		setTrial(true)
		window.scrollTo(0, 0)
	}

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
					setSignInEmail('')
					setAuthError('')
					setGuestMode(false)
					setUser(current)
					window.scrollTo(0, 0)
				}}
				onDone={email => {
					setInvitation(null)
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
			onTrial={startTrial}
			onBrowse={() => {
				setGuestMode(true)
				window.scrollTo(0, 0)
			}}
		/>
	}

	function leaveGuestMode() {
		setGuestMode(false)
		window.scrollTo(0, 0)
	}

	const guestLabel = user ? t("Continue to account", "الانتقال إلى حسابك") : t("Sign in", "تسجيل الدخول")
	const account: AccountAction | undefined = uploadsConfigured && guestMode
		? { label: guestLabel, run: leaveGuestMode }
		: user && !signingOut
			? { label: t("Sign out", "تسجيل الخروج"), run: signOut }
			: undefined

	return (
		<PracticeActivity.Provider value={countPractice}>
			<PracticeScreens trial={trial} key={trial ? 'trial' : guestMode ? 'guest' : user?.email ?? 'account'}
				email={user?.email} account={account} uploadsEnabled={uploadsEnabled}>
				{authError && <p role="alert">{authError}</p>}
				{uploadsConfigured && guestMode && (
					<div className="account-bar guest-account">
						{trial ? <p>{t("Guest practice · One free check on “A rainy day”. Other lessons stay local.", "تدرّب كضيف واحصل على تقييم مجاني واحد لنص «يوم ممطر». تبقى تسجيلات الدروس الأخرى على جهازك.")}</p> : (
							<>
								<p>{t("Guest practice: recordings stay in your browser.", "تتدرّب كضيف. تبقى تسجيلاتك في متصفحك.")}</p>
								<button type="button" onClick={startTrial}>{t("Try a free pronunciation check", "جرّب تقييم النطق مجانًا")}</button>
							</>
						)}
						{wide && <button type="button" onClick={leaveGuestMode}>{guestLabel}</button>}
					</div>
				)}
				{user && !guestMode && (
					<div className="account-bar">
						<span role="status">{user.email ? t(`Signed in as ${user.email}`, `سجّلت الدخول باسم ${isolate(user.email)}`) : t("Signed in", "تم تسجيل الدخول")}</span>{' '}
						{wide && <button type="button" onClick={signOut} disabled={signingOut}>
							{signingOut ? t("Signing out…", "جارٍ تسجيل الخروج…") : t("Sign out", "تسجيل الخروج")}
						</button>}
						{user.isAdmin && !signingOut && <PracticeSummary />}
						{user.isAdmin && !signingOut && <InviteBetaTester />}
						{countPractice && (
							<p className="practice-notice">
								{t("Daily counts on your beta account cover recording starts and completions, local and guided retakes, checks, example plays and comparisons offered and played. These counts contain no audio.",
									"نحصي يوميًا عدد مرات بدء التسجيل وإكماله وإعادته محليًا أو بتوجيه، والتقييمات وتشغيل الأمثلة وعرض المقارنات وتشغيلها. لا تشمل هذه الإحصاءات أي صوت.")}
							</p>
						)}
					</div>
				)}
			</PracticeScreens>
		</PracticeActivity.Provider>
	)
}

type PracticeScreensProps = { email?: string | null; trial: boolean; account?: AccountAction; uploadsEnabled: boolean; children: ReactNode }

function PracticeScreens({ email, trial, account, uploadsEnabled, children }: PracticeScreensProps) {
	const navigation = usePracticeNavigation(trial ? 1 : undefined)
	const { practice, daily } = navigation
	const recommendations = useDailyPractice(uploadsEnabled, !practice, daily?.date)
	const { plan } = recommendations
	const [session, setSession] = useState<PracticeSession>()
	const [recapHidden, setRecapHidden] = useState(false)
	const [selectedDifficulty, setSelectedDifficulty] = useState<Passage['difficulty'] | null>(null)
	const [slowExamples, setSlowExamples] = useState(false)

	function updateSession(next: PracticeSession) {
		setSession(next)
		setRecapHidden(false)
		navigation.showRecap()
	}

	if (uploadsEnabled && daily && plan && daily.date === plan.practiceDate) return (
		<DailyPractice key={navigation.pageKey} navigation={navigation} plan={plan} initialWord={daily.wordId}
			onComplete={recommendations.complete} saveError={recommendations.saveError}
			slow={slowExamples} onSlowChange={setSlowExamples} />
	)

	if (practice) return (
		<PracticePage
			key={navigation.pageKey}
			passageId={practice.id}
			guestTrial={trial && practice.id === 1}
			initialTarget={practice.target}
			session={session}
			onSessionChange={updateSession}
			selectedDifficulty={selectedDifficulty}
			account={account}
			uploadsEnabled={uploadsEnabled}
			navigation={navigation}
			slowExamples={slowExamples}
			onSlowChange={setSlowExamples}
		/>
	)

	return (
		<LessonSelectionPage
			daily={uploadsEnabled && !recommendations.failed && <PipHome email={email} plan={plan}
				openWord={navigation.startDaily} openLesson={navigation.startPractice} />}
			onRetryDaily={uploadsEnabled && recommendations.failed ? recommendations.retry : undefined}
			account={account}
			menu={navigation.menu}
			selectedDifficulty={selectedDifficulty}
			onDifficultyChange={setSelectedDifficulty}
			onStartPractice={navigation.startPractice}
			session={session}
			recapHidden={recapHidden}
			onRecapHidden={setRecapHidden}
		>
			{children}
		</LessonSelectionPage>
	)
}
