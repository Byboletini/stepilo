export type WorldCatalogJob={id:string;postingId:string;provider:'smartrecruiters';board:string;title:string;company:string;country:string;city:string;url:string;publishedAt?:string;checkedAt:string;excerpt:string;employmentType:string};
export type WorldCatalogCountry={code:string;checkedAt:string;jobs:WorldCatalogJob[]};
export type WorldCatalogSummary={countries:{code:string;count:number;checkedAt:string|null;stale:boolean;error?:string}[];countriesWithJobs:number;totalJobs:number;targetCountries:number;checkedAt:string|null;canRefresh?:boolean};
export type WorldCatalogResponse={summary:WorldCatalogSummary;country:string;jobs:WorldCatalogJob[]};
