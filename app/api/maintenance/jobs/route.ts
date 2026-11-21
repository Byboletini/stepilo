import {worldCatalog,worldCatalogMaintenance} from '@/lib/world-catalog';
import {json,sameOrigin,failure} from '@/lib/server';
import {requireMaintenanceOperator} from '@/lib/maintenance-auth';
import {syncScheduled,searchStatus,serviceSearchStatus} from '@/lib/search';
// On a public Site the dispatcher service token alone is insufficient: it has
// no visitor identity. Unattended maintenance uses the operator's connected MCP.
export async function GET(){try{await requireMaintenanceOperator();const state=await searchStatus('service-status');const s=state.source;return json({source:s?{lastChecked:s.lastChecked,total:s.total,upToDate:s.waiting,mode:s.mode}:null,europe:await serviceSearchStatus(),worldCatalog:(await worldCatalog()).summary});}catch(e){return failure(e);}}
export async function POST(request:Request){try{if(request.headers.has('origin'))sameOrigin(request);await requireMaintenanceOperator();const world=await worldCatalogMaintenance();return json({result:{...await syncScheduled(),worldCatalog:world}});}catch(e){return failure(e);}}
