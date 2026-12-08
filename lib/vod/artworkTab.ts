// Frequency manifest "Artwork" tab (ported from next_vod_master_sync).
import moment from "moment"
import type { VideoModel } from "./model"

export const generateArtworkTab = (videos: VideoModel[]) => {

    const content: string[][] = [["guid",	'thumbnail_file', 'thumbnail_type', 'metadata_update_date']]
    const errors: string[][] = []

    videos.forEach(video => {
        if (video.textlessArtFilename) {
            const row = [video.guid, video.textlessArtFilename, "Textless", moment().format('YYYY-MM-DDTHH:mm:ss') + "Z"];
            content.push(row)
        }
        else {
            errors.push([video.title, 'Textless Art Filename', 'No Textless Art File found', moment().format('YYYY-MM-DD')])
        }

        if ( video.verticalArtFilename){
            const row = [video.guid, video.verticalArtFilename, "Texted", moment().format('YYYY-MM-DDTHH:mm:ss') + "Z"];
            content.push(row)
        }
        else {
            errors.push([video.title, 'Vertical Art Filename', 'No Vertical Art File Name found', moment().format('YYYY-MM-DD')])
        }

        if (video.artFilename) {
            const row = [video.guid, video.artFilename, "",  moment().format('YYYY-MM-DDTHH:mm:ss') + "Z"];
            content.push(row)
        }
        else {
            errors.push([video.title, 'Art Filename', 'No Art File found', moment().format('YYYY-MM-DD')])
        }
        
        
    })

    return {
        content, 
        errors,
    }
}