import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Brand from '../components/Brand'
import Button from '../components/Button'
import Icon from '../components/Icon'
import Notice from '../components/Notice'
import { api, dashboardPathForRole, saveSession } from '../lib/api'
import { supabase } from '../lib/supabaseClient'

const roleOptions = [
  ['Student', 6],
  ['Club Pres.', 4],
  ['Faculty', 3],
  ['HOD', 2],
  ['Admin', 1],
]

function LoginPage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState('login')
    const [selectedRole, setSelectedRole] = useState(6)
  const [showPassword, setShowPassword] = useState(false)
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    password: '',
    department_id: '',
    phone: '',
    gender: '',
    student_id: '',
  })
  const [departments, setDepartments] = useState([])
  const [status, setStatus] = useState({ loading: false, message: '', tone: 'info' })

  useEffect(() => {
    api.catalog()
      .then((catalog) => setDepartments(catalog.departments))
      .catch(() => setDepartments([]))
  }, [])

  // Clear validation/error messages whenever toggling between login and register modes
  useEffect(() => {
    setStatus({ loading: false, message: '', tone: 'info' })
  }, [mode])

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  // Initiate Google OAuth sign-in
  const handleGoogleSignIn = async () => {
    if (!supabase) {
      setStatus({ loading: false, message: 'Google sign-in is not configured.', tone: 'danger' })
      return
    }

    setStatus({ loading: true, message: 'Redirecting to Google sign-in...', tone: 'info' })
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/login` },
    })

    if (error) {
      setStatus({ loading: false, message: error.message || 'Failed to start Google sign-in.', tone: 'danger' })
    }
  }

  // Exchange a Supabase OAuth session for a Campus-Y backend JWT
  useEffect(() => {
    if (!supabase) return

    let active = true
    let exchanging = false

    const params = new URLSearchParams(window.location.search)
    const oauthError = params.get('error_description') || params.get('error')
    if (oauthError) {
      setStatus({ loading: false, message: oauthError, tone: 'danger' })
    }

    const exchangeSupabaseSession = async (session) => {
      if (!active || exchanging || !session?.access_token) return
      exchanging = true
      setStatus({ loading: true, message: 'Completing Google sign-in...', tone: 'info' })

      try {
        const backendSession = await api.googleLogin({
          access_token: session.access_token,
        })

        if (!active) return
        saveSession(backendSession)
        navigate(dashboardPathForRole(backendSession.user.role_id), { replace: true })
      } catch (error) {
        await supabase.auth.signOut().catch(() => {})
        if (active) {
          exchanging = false
          setStatus({
            loading: false,
            message: 'Google sign-in succeeded but backend login failed: ' + error.message,
            tone: 'danger',
          })
        }
      }
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === 'INITIAL_SESSION' || event === 'SIGNED_IN') && session) {
        exchangeSupabaseSession(session)
      }
    })

    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (!active) return
      if (error) {
        setStatus({ loading: false, message: error.message, tone: 'danger' })
        return
      }
      if (session) {
        exchangeSupabaseSession(session)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [navigate])

  const submit = async (event) => {
    event.preventDefault()
    setStatus({ loading: true, message: '', tone: 'info' })

    try {
      if (mode === 'register') {
        await api.register({
          ...form,
          department_id: Number(form.department_id),
          role_id: selectedRole,
        })
      }

      const session = await api.login({ email: form.email, password: form.password })

      if (mode === 'login' && Number(session.user.role_id) !== selectedRole) {
        throw new Error(`This account belongs to the ${roleOptions.find(([, id]) => id === Number(session.user.role_id))?.[0] || 'selected'} role.`)
      }

      saveSession(session)
      navigate(dashboardPathForRole(session.user.role_id))
    } catch (error) {
      setStatus({ loading: false, message: error.message, tone: 'danger' })
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={submit}>
        <Brand />
        <div>
          <h2>{mode === 'login' ? 'Welcome Back' : 'Create Account'}</h2>
          <p>{mode === 'login' ? 'Log in to your account to continue' : 'Register with the role approved by your college'}</p>
        </div>
        {mode === 'login' ? (
          <div className="role-grid">
            {roleOptions.map(([role, id]) => (
              <button
                className={selectedRole === id ? 'selected' : ''}
                key={role}
                onClick={() => setSelectedRole(id)}
                type="button"
              >
                {role}
              </button>
            ))}
          </div>
        ) : (
          <Notice>New accounts are created as students. An administrator can assign staff roles later.</Notice>
        )}
        {status.message && <Notice tone={status.tone}>{status.message}</Notice>}
        {mode === 'register' && (
          <>
            <div className="form-row">
              <label>
                <span>First Name</span>
                <input name="first_name" onChange={updateField} placeholder="Hardik" required value={form.first_name} />
              </label>
              <label>
                <span>Last Name</span>
                <input name="last_name" onChange={updateField} placeholder="Gupta" value={form.last_name} />
              </label>
            </div>
            <label>
              <span>Student ID / Faculty ID </span>
              <input name="student_id" onChange={updateField} placeholder="e.g. 21CS001" required value={form.student_id} />
            </label>
            <label>
              <span>Department</span>
              <select name="department_id" onChange={updateField} required value={form.department_id}>
                <option value="">Select department</option>
                {departments.map((department) => (
                  <option key={department.department_id} value={department.department_id}>
                    {department.department_name} ({department.department_code})
                  </option>
                ))}
              </select>
            </label>
            <div className="form-row">
              <label>
                <span>Gender</span>
                <select name="gender" onChange={updateField} required value={form.gender}>
                  <option value="">Select gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </label>
              <label>
                <span>Phone</span>
                <input name="phone" onChange={updateField} placeholder="Optional phone number" value={form.phone} />
              </label>
            </div>
          </>
        )}
        <label>
          <span>Email Address</span>
          <input name="email" onChange={updateField} placeholder="name@university.edu" required type="email" value={form.email} />
        </label>
        <label>
          <span>Password</span>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <input
              minLength="8"
              name="password"
              onChange={updateField}
              placeholder="Password"
              required
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              style={{ width: '100%', paddingRight: '44px' }}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              style={{
                position: 'absolute',
                right: '12px',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '4px',
              }}
            >
              <Icon name={showPassword ? 'eyeOff' : 'eye'} />
            </button>
          </div>
        </label>
        <label className="remember-row">
            {mode === 'login' && (
              <button
                type="button"
                onClick={() => navigate('/forgot-password')}
                style={{
                  background: 'none',
                   border: 'none',
                  color: 'var(--primary)',
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  padding: 0
                }}
              >
                Forgot Password?
              </button>
            )}
        </label>
        <Button className="wide" disabled={status.loading} icon="arrowRight" type="submit">
          {status.loading ? 'Working...' : mode === 'login' ? 'Sign In to Campus-Y' : 'Create and Sign In'}
        </Button>
        <button className="google-button" disabled={status.loading} type="button" onClick={handleGoogleSignIn}>
          <Icon name="google" />
          Continue with Google
        </button>
        <p className="auth-link">
          {mode === 'login' ? 'Do not have an account?' : 'Already registered?'}{' '}
          <button
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login')
              setSelectedRole(6)
              setStatus({ loading: false, message: '', tone: 'info' })
            }}
            type="button"
          >
            {mode === 'login' ? 'Create Account' : 'Sign In'}
          </button>
        </p>
      </form>
    </main>
  )
}

export default LoginPage
