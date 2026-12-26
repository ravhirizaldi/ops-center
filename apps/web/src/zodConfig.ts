import { z } from 'zod'

// Skip Zod's Function() probe under the workspace's strict script policy.
z.config({ jitless: true })
