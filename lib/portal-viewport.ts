export const portalViewport={width:1280,height:800,deviceScaleFactor:1,mobile:false};
type Connection={command:(method:string,params:Record<string,unknown>,sessionId?:string)=>Promise<unknown>};

// The remote canvas must use CSS pixels, independently of the viewer's Retina density.
export async function fitPortalViewport(browser:Connection,sessionId:string){
 await browser.command('Emulation.setDeviceMetricsOverride',portalViewport,sessionId);
 await browser.command('Emulation.setPageScaleFactor',{pageScaleFactor:1},sessionId);
}
