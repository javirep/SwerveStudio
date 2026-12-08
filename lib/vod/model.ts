// The title shape the avails/MDU templates read (same field names as next_vod_master_sync's Master Tracker model,
// so the ported templates work unchanged). Built from the database by lib/vod/data.ts.

export type SeriesModel = {
  id: string; // Series GUID
  seriesName: string;
  seriesLicensor: string;
  seriesSlingId: string;
  seriesSynopsis: string;
  seriesShortSynopsis: string;
  seriesReleaseDate: string;
  seriesRating: string;
  seriesGenre: string;
  seriesTags: string;
  seriesArtFilename: string; // default art
  seriesVerticalArtFilename: string;
  seriesTextlessArtFilename: string; // background art
  seriesBoxArtFilename: string;
  seriesHeroArtFilename: string;
  seriesTMSID: string;
};

export type VideoModel = {
  id: string; // Title GUID
  guid: string;
  title: string;
  licensor: string;
  type: string;
  synopsis: string;
  shortSynopsis: string;
  seriesTitle: string;
  series?: SeriesModel;
  season: string;
  episode: string;
  rating: string;
  duration: string; // minutes
  releaseDate: string;
  countryOfOrigin: string;
  genre: string; // "boxing, sports"
  tags: string;
  mainCast: string;
  filePath: string;
  videoFilename: string;
  originalVideoFilename: string;
  originalCaptionsFilename: string;
  captionsFilename: string;
  originalArtFilename: string;
  artFilename: string;
  textlessArtFilename: string;
  verticalArtFilename: string;
  women: string;
  TMSID: string;
  adBreaks: string; // "HH:MM:SS;FF, HH:MM:SS;FF"
  slingCategory: string;
  slingId: string;
  dealId: string;
  rightsStart: string; // from the title's deal
  rightsEnd: string;
  rightsTerritory: string; // "WW" or "US, CA, GB"
  brandedVOD: string;
  unbrandedVOD: string;
  thirdPartyLinear: string;
  // Signed Wasabi links for XML feeds, by placeholder name (titleVideo, titleCaptions, titleArt, seriesDefaultArt...).
  links?: Record<string, string>;
};
