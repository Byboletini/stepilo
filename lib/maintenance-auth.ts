import {owner,HttpError} from './server';
import {billingAdmin} from './billing';
// Public Site access is not permission to run updates for other profiles.
// Sites supplies the authenticated caller for both browser and MCP requests.
export async function requireMaintenanceOperator(){
 const id=await owner();
 if(!billingAdmin(id))throw new HttpError(403,'Vedlikehold krever operatørtilgang.');
 return id;
}
