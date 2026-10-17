// This shared predicate keeps logo references available to the branding step,
// while excluding them from ordinary article photo recommendations.
export function isArticleBrandLogoAsset(asset){
 return asset?.provenance?.usageRole==='brand-logo'||asset?.kind==='image'&&/logo|标志|标识|商标/i.test(String(asset.name||''));
}
