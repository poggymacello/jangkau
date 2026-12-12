/**
 * DIBUAT OTOMATIS oleh scripts/merapi/views.mjs (2026-12-11). Jangan diedit tangan.
 * elev: ketinggian tanah (m dpl) dari Open-Meteo / Copernicus DEM.
 */
export type SiteView = {
  elev: number
}
export const SUMMIT_ELEV = 2848
export const SITE_VIEWS: Record<string, SiteView> = {"pasar-bubrah":{"elev":2648},"camp-yoyok":{"elev":2185},"pos-bayangan":{"elev":2053},"bukit-klangon":{"elev":1187},"petilasan-mbah-marijan-kinahrejo":{"elev":1093},"viewpoint-lava-solidified-merapi":{"elev":1076},"bunker-kaliadem":{"elev":1104},"kalitengah-lor":{"elev":1130},"gerpang-merapi":{"elev":1060},"merapiland":{"elev":1055},"watukemloso-camp-area":{"elev":1024},"paud-tunas-merapi":{"elev":1103},"tambang-pasir-ilegal":{"elev":1042},"titik-pandang-kali-boyong":{"elev":1222},"kaliadem":{"elev":1000},"panorama-view":{"elev":980},"kalitengah-kidul":{"elev":1008},"bumi-perkemahan-karang-pramuka":{"elev":969},"tambang-pasir-ilegal-ngablak":{"elev":973},"pondok-pesantren-bidayatu-salihin":{"elev":907},"sd-sanjaya":{"elev":889},"tk-indriyasana":{"elev":889},"tambang-pasir-kali-bebeng":{"elev":805}}
