import { sqliteTable, text, integer, index, uniqueIndex, primaryKey } from 'drizzle-orm/sqlite-core';
export const employerSources=sqliteTable('employer_sources',{id:text('id').notNull(),ownerId:text('owner_id').notNull(),data:text('data').notNull(),createdAt:text('created_at').notNull()},t=>[primaryKey({columns:[t.ownerId,t.id]})]);
export const profiles = sqliteTable('profiles', {
  ownerId:text('owner_id').primaryKey(), data:text('data').notNull(), updatedAt:text('updated_at').notNull(),
});
export const jobs = sqliteTable('jobs', {
  id:text('id').primaryKey(), ownerId:text('owner_id').notNull(), data:text('data').notNull(), createdAt:text('created_at').notNull(),
},t=>[index('jobs_owner_idx').on(t.ownerId)]);
export const applications = sqliteTable('applications', {
  id:text('id').primaryKey(), ownerId:text('owner_id').notNull(), jobId:text('job_id').notNull(), data:text('data').notNull(), updatedAt:text('updated_at').notNull(),
},t=>[index('applications_owner_idx').on(t.ownerId)]);
export const aiUsage = sqliteTable('ai_usage', {
  id:text('id').primaryKey(), count:integer('count').notNull().default(0),
});

export const credentials=sqliteTable('credentials',{ownerId:text('owner_id').primaryKey(),encrypted:text('encrypted').notNull(),updatedAt:text('updated_at').notNull()});
export const vacancies=sqliteTable('vacancies',{id:text('id').primaryKey(),data:text('data').notNull(),updatedAt:text('updated_at').notNull()});
export const syncState=sqliteTable('sync_state',{id:text('id').primaryKey(),data:text('data').notNull()});

export const documents=sqliteTable('documents',{id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),data:text('data').notNull(),createdAt:text('created_at').notNull()},t=>[index('documents_owner_idx').on(t.ownerId)]);
export const submissions=sqliteTable('submissions',{id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),jobId:text('job_id').notNull(),applicationId:text('application_id').notNull(),status:text('status').notNull(),data:text('data').notNull(),updatedAt:text('updated_at').notNull()},t=>[index('submissions_owner_idx').on(t.ownerId),index('submissions_owner_job_idx').on(t.ownerId,t.jobId)]);
export const notifications=sqliteTable('notifications',{id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),data:text('data').notNull(),readAt:text('read_at'),createdAt:text('created_at').notNull()});
export const pushSubscriptions=sqliteTable('push_subscriptions',{id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),data:text('data').notNull(),createdAt:text('created_at').notNull()});
export const serviceCredentials=sqliteTable('service_credentials',{id:text('id').primaryKey(),encrypted:text('encrypted').notNull(),updatedAt:text('updated_at').notNull()});
export const portalSessions=sqliteTable('portal_sessions',{id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),jobId:text('job_id').notNull(),data:text('data').notNull(),createdAt:text('created_at').notNull()},t=>[index('portal_sessions_owner_job_idx').on(t.ownerId,t.jobId)]);

export const portalPreferences=sqliteTable('portal_preferences',{ownerId:text('owner_id').primaryKey(),data:text('data').notNull()});
export const portalAccounts=sqliteTable('portal_accounts',{id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),host:text('host').notNull(),email:text('email').notNull(),encrypted:text('encrypted').notNull(),generated:integer('generated').notNull().default(0),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull()},(t)=>[uniqueIndex('portal_accounts_owner_host').on(t.ownerId,t.host)]);

export const billingAccounts=sqliteTable('billing_accounts',{ownerId:text('owner_id').primaryKey(),customerId:text('customer_id'),subscriptionId:text('subscription_id'),plan:text('plan'),status:text('status').notNull().default('inactive'),trialStartedAt:text('trial_started_at'),trialEndsAt:text('trial_ends_at'),periodStart:text('period_start'),periodEnd:text('period_end'),billingInterval:text('billing_interval').notNull().default('month'),cancelAtPeriodEnd:integer('cancel_at_period_end').notNull().default(0),updatedAt:text('updated_at').notNull()},t=>[uniqueIndex('billing_customer_unique').on(t.customerId),uniqueIndex('billing_subscription_unique').on(t.subscriptionId)]);
export const appleBillingAccounts=sqliteTable('apple_billing_accounts',{
 ownerId:text('owner_id').primaryKey(),accountToken:text('account_token').notNull().unique(),
});
export const appleSubscriptions=sqliteTable('apple_subscriptions',{
 id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),environment:text('environment').notNull(),
 originalTransactionId:text('original_transaction_id').notNull(),productId:text('product_id').notNull(),
 status:text('status').notNull(),periodStart:integer('period_start').notNull(),periodEnd:integer('period_end').notNull(),
 cancelAtPeriodEnd:integer('cancel_at_period_end').notNull(),checkedAt:integer('checked_at').notNull(),
},t=>[index('apple_subscriptions_owner_environment').on(t.ownerId,t.environment)]);
export const applicationUsage=sqliteTable('application_usage',{id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),jobId:text('job_id').notNull(),period:text('period').notNull(),state:text('state').notNull(),reservedAt:text('reserved_at').notNull()});
export const billingEvents=sqliteTable('billing_events',{id:text('id').primaryKey(),type:text('type').notNull(),state:text('state').notNull(),startedAt:text('started_at').notNull(),processedAt:text('processed_at'),customerId:text('customer_id'),subscriptionId:text('subscription_id'),requiresReview:integer('requires_review').notNull().default(0)});

export const worldCatalog=sqliteTable('world_catalog',{country:text('country').primaryKey(),data:text('data').notNull(),checkedAt:text('checked_at').notNull(),jobCount:integer('job_count').notNull().default(0),lastError:text('last_error')});

// External identity is linked explicitly; editable profile emails never grant ownership.
export const authIdentities=sqliteTable('auth_identities',{providerUserId:text('provider_user_id').primaryKey(),ownerId:text('owner_id').notNull(),createdAt:text('created_at').notNull()},t=>[uniqueIndex('auth_identity_owner_unique').on(t.ownerId)]);
export const authFlows=sqliteTable('auth_flows',{id:text('id').primaryKey(),encrypted:text('encrypted').notNull(),expiresAt:integer('expires_at').notNull()});
export const authSessions=sqliteTable('auth_sessions',{id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),providerUserId:text('provider_user_id').notNull(),sealed:text('sealed').notNull(),expiresAt:integer('expires_at').notNull(),refreshLock:integer('refresh_lock').notNull().default(0)});

export const adminAudit=sqliteTable('admin_audit',{id:text('id').primaryKey(),actorOwnerId:text('actor_owner_id').notNull(),actorEmail:text('actor_email').notNull(),targetOwnerId:text('target_owner_id').notNull(),reason:text('reason').notNull(),createdAt:text('created_at').notNull()},t=>[index('admin_audit_created_idx').on(t.createdAt)]);

export const agentQueue=sqliteTable('agent_queue',{ownerId:text('owner_id').primaryKey(),dueAt:text('due_at').notNull(),leaseUntil:integer('lease_until').notNull().default(0),leaseToken:text('lease_token'),updatedAt:text('updated_at').notNull()},t=>[index('agent_queue_due_idx').on(t.dueAt,t.leaseUntil)]);

// Public employer evidence and public career-page snapshots, shared across profiles.
export const employerDirectory=sqliteTable('employer_directory',{id:text('id').primaryKey(),country:text('country').notNull(),sector:text('sector').notNull(),website:text('website').notNull(),data:text('data').notNull(),updatedAt:text('updated_at').notNull()},t=>[index('employer_directory_country_sector_idx').on(t.country,t.sector)]);
export const employerCrawls=sqliteTable('employer_crawls',{website:text('website').primaryKey(),data:text('data').notNull(),nextAt:text('next_at').notNull(),checkedAt:text('checked_at'),leaseUntil:integer('lease_until').notNull().default(0),leaseToken:text('lease_token')},t=>[index('employer_crawls_due_idx').on(t.nextAt,t.leaseUntil)]);

// Delivery allowance is separate from legacy draft-preparation usage.
export const deliveryUsage=sqliteTable('delivery_usage',{id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),jobId:text('job_id').notNull(),period:text('period').notNull(),state:text('state').notNull(),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull()},t=>[uniqueIndex('delivery_usage_owner_job').on(t.ownerId,t.jobId),index('delivery_usage_period').on(t.ownerId,t.period,t.state)]);
