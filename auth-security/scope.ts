import { SecurityError } from "./policy";
export function inScope(p:{role:string;stateId:string|null;lgaId:string|null;wardId:string|null}, unit:{stateId:string;lgaId:string;wardId:string}) {
 if(p.role==="state_administrator") return !!p.stateId && p.stateId===unit.stateId;
 if(p.role==="lga_coordinator") return !!p.stateId && !!p.lgaId && p.stateId===unit.stateId && p.lgaId===unit.lgaId;
 if(p.role==="ward_coordinator") return !!p.stateId && !!p.lgaId && !!p.wardId && p.stateId===unit.stateId && p.lgaId===unit.lgaId && p.wardId===unit.wardId;
 return true;
}
export function hasScope(p:{role:string;stateId:string|null;lgaId:string|null;wardId:string|null}) {
 if(p.role==="state_administrator") return !!p.stateId;
 if(p.role==="lga_coordinator") return !!p.stateId && !!p.lgaId;
 if(p.role==="ward_coordinator") return !!p.stateId && !!p.lgaId && !!p.wardId;
 return true;
}
export function enforceUnitScope(p:Parameters<typeof inScope>[0],unit:Parameters<typeof inScope>[1]) {
 if(!inScope(p,unit)) throw new SecurityError(403,"Outside assigned area");
}
