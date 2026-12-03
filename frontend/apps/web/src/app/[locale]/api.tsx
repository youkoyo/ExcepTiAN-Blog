import 'server-only'

import { cache } from 'react'

import { getDjangoAggregate } from '~/lib/django-public'

// Metadata, the locale shell and its providers share the same public identity.
export const fetchAggregationData = cache(getDjangoAggregate)
