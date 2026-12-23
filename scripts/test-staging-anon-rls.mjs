import { readFileSync } from 'node:fs'

const expectedUrl = 'https://efxwxswmxiyzzjtocoer.supabase.co'
const envText = readFileSync('.env.staging.local', 'utf8')
const env = Object.fromEntries(
  envText.split(/\r?\n/).flatMap(line => {
    const match = line.match(/^([^#=]+)=(.*)$/)
    return match ? [[match[1], match[2]]] : []
  }),
)
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY

if (url !== expectedUrl || !key) {
  throw new Error('Expected the staging URL and public anon/publishable key in .env.staging.local')
}

let keyType = 'publishable'
if (!key.startsWith('sb_publishable_')) {
  const tokenParts = key.split('.')
  if (tokenParts.length < 2) throw new Error('Unrecognized public key format')
  const claims = JSON.parse(Buffer.from(tokenParts[1], 'base64url').toString('utf8'))
  keyType = `legacy_jwt_${claims.role ?? 'unknown'}`
  if (claims.role !== 'anon') throw new Error('Refusing to run with a non-anonymous JWT key')
}

console.log(`Target: staging ${expectedUrl}; key type: ${keyType}`)
const headers = { apikey: key }
const keyCheck = await fetch(`${url}/auth/v1/settings`, { headers })
if (!keyCheck.ok) throw new Error(`Staging public key preflight failed: HTTP ${keyCheck.status}`)
console.log(`PASS public-key preflight status=${keyCheck.status}`)
const tables = [
  ['profiles', 'id', { display_name: 'anonymous probe' }],
  ['accounts', 'id', { name: 'anonymous probe' }],
  ['transactions', 'id', { description: 'anonymous probe' }],
  ['categories', 'id', { name: 'anonymous probe' }],
  ['budgets', 'id', { amount_limit: 1 }],
  ['savings_goals', 'id', { name: 'anonymous probe' }],
  ['goal_contributions', 'id', { amount: 1 }],
  ['bills', 'id', { name: 'anonymous probe' }],
  ['notifications', 'id', { title: 'anonymous probe' }],
  ['notification_preferences', 'user_id', { bill_reminders: false }],
]

for (const [table, column] of tables) {
  const endpoint = `${url}/rest/v1/${table}?select=${column}&limit=1`
  const response = await fetch(endpoint, { headers })
  if (response.status === 401 || response.status === 403) {
    console.log(`PASS GET ${endpoint} status=${response.status} rows=denied`)
    continue
  }
  if (response.status !== 200) throw new Error(`Unexpected GET status for ${table}: ${response.status}`)

  const rows = await response.json()
  if (!Array.isArray(rows) || rows.length !== 0) {
    throw new Error(`Anonymous read exposed rows from ${table}; row contents were suppressed`)
  }
  console.log(`PASS GET ${endpoint} status=${response.status} rows=0`)
}

const absentId = '00000000-0000-0000-0000-000000000000'
for (const [table, column, updatePayload] of tables) {
  for (const method of ['PATCH', 'DELETE']) {
    const endpoint = `${url}/rest/v1/${table}?${column}=eq.${absentId}`
    const response = await fetch(endpoint, {
      method,
      headers: {
        ...headers,
        ...(method === 'PATCH' ? { 'content-type': 'application/json' } : {}),
        prefer: 'return=representation',
      },
      ...(method === 'PATCH' ? { body: JSON.stringify(updatePayload) } : {}),
    })
    if (response.status !== 401 && response.status !== 403) {
      throw new Error(`Anonymous ${method} was not denied for ${table}; status=${response.status}`)
    }
    console.log(`PASS ${method} ${endpoint} status=${response.status} rows=denied`)
  }
}

const writeEndpoint = `${url}/rest/v1/notifications`
const writeResponse = await fetch(writeEndpoint, {
  method: 'POST',
  headers: { ...headers, 'content-type': 'application/json', prefer: 'return=minimal' },
  body: JSON.stringify({
    user_id: '00000000-0000-0000-0000-000000000000',
    kind: 'anonymous_rls_probe',
    title: 'Anonymous RLS regression probe',
    body: 'This request must be rejected.',
    entity_type: null,
    entity_id: null,
    scheduled_at: new Date().toISOString(),
  }),
})

if (writeResponse.status !== 401 && writeResponse.status !== 403) {
  throw new Error(`Anonymous insert was not denied; status=${writeResponse.status}`)
}
console.log(`PASS POST ${writeEndpoint} status=${writeResponse.status} rows=denied`)
