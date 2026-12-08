// Generic avails/MDU engine, ported from next_vod_master_sync (app/api/utils/generateTemplate.ts).
// Each template (lib/vod/masters) is a list of columns: header, source key ("series_x" reads video.series.x),
// default value, transform and validation. Changes from the old app are marked "Fix:".
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import moment from "moment";
import { create } from "xmlbuilder2";
import type { XMLBuilder } from "xmlbuilder2/lib/interfaces";
import { genresMaster } from "./masters/genresMaster";
import type { transformType, ValueDefinition, XmlNodeDefinition, XmlOutputDefinition } from "./masters/types";
import type { VideoModel } from "./model";

// Fix: dates in defaults are computed per file, not once when the server starts.
// "{{today}}", "{{today+60}}", "{{today:MM/DD/YYYY}}", "{{now}}" (UTC timestamp).
function resolveDefault(value: any) {
    if (typeof value !== "string" || !value.startsWith("{{")) return value
    const m = /^\{\{(today|now)(?:\+(\d+))?(?::([^}]+))?\}\}$/.exec(value)
    if (!m) return value
    if (m[1] === "now") return moment.utc().format("YYYY-MM-DDTHH:mm:ss") + "Z"
    return moment().add(Number(m[2] ?? 0), "day").format(m[3] ?? "YYYY-MM-DD")
}

// Fix: "$titleVideo$"-style placeholders in XML feeds are replaced with signed Wasabi links here
// (the old app left them for a separate Python script).
function fillLinks(value: any, video: VideoModel) {
    if (typeof value !== "string" || !value.includes("$")) return value
    return value.replace(/\$([A-Za-z]+)\$/g, (_all, name: string) => video.links?.[name] ?? "")
}


type validationOutputType = {
    success: boolean;
    errorMessage?: string;
}

export const generateTab = (masterField: ValueDefinition[], videos: VideoModel[]) => {

    // Fix: skipped (validation-only) columns no longer leave empty header cells.
    const header = masterField.filter(field => !field.skipOutput).map(field => field.header);
    const errors: any[][] = [];

    const content = videos.map((video, index) => {
        const row: any[] = [];

        masterField.forEach(originalField => {
            const field: ValueDefinition = JSON.parse(JSON.stringify(originalField))
            let value = resolveDefault(field.defaultValue)
            let data: any = video
            const subFieldsArray = field.key.split("_") 

            while ( subFieldsArray.length > 1 && data){
                data = data[subFieldsArray[0]]
                subFieldsArray.shift()
                field.key = subFieldsArray[0]
            }

            // Here the value gets assigned
            if (field.key && data && data[field.key] && data[field.key] != '') {
                if (field.transform) {
                    value = transform(data[field.key], field.transform.type, field.transform.from, field.transform.to, field.transform.using?.map(useField => (video as any)[useField]))
                }
                else {
                    value = data[field.key]
                }
            }

            // Here we validate for errors
            const isRequiredField = field.validation && field.validation.required
            const isConditionallyRequiredField = field.validation && field.validation.requiredIfField && !!(video as any)[field.validation.requiredIfField] /* Fix: a missing field (movies have no series) no longer counts as filled */

            if ( isRequiredField || isConditionallyRequiredField ) {
                const validationOutput: validationOutputType = isRequired( value )
                if (!validationOutput.success) {
                    const errorMessage = isConditionallyRequiredField && field.validation ? (
                        validationOutput.errorMessage + `. This field is required because the field ${field.validation.requiredIfField} is not empty`
                    ) : (
                        validationOutput.errorMessage
                    )

                    errors.push([video.title, field.header, errorMessage, moment().format('YYYY-MM-DD')])
                }
            }

            if (field.validation && field.validation.format) {
                const validationOutput: validationOutputType = isFormated( value, field.validation.format )
                if (!validationOutput.success) {
                    errors.push([video.title, field.header, validationOutput.errorMessage, moment().format('YYYY-MM-DD')])
                }
            }

            if ( field.validation && field.validation.afterThan ) {
                const threshold = row[field.validation.afterThan];
                const isBeforeThanResult = isBeforeThan( value, threshold )

                if ( isBeforeThanResult.success ) {
                    errors.push([video.title, field.header, `${field.key} ( ${value} ) should be later than ${threshold.replaceAll('"', "")}`, moment().format('YYYY-MM-DD')])
                }
            }

            if ( field.validation && field.validation.futureDate ) {
                const isBeforeThanResult = isBeforeThan( value, moment().format('YYYY-MM-DD') )

                if ( isBeforeThanResult.success ) {
                    errors.push([video.title, field.header, `"${field.key} (value: ${value}) should be in the future"`, moment().format('YYYY-MM-DD')])
                }
            }

            if ( field.validation && field.validation.maxLength ) {
                if ( !noLongerThan( value, field.validation.maxLength ) ) {
                    errors.push([video.title, field.header, `"${field.header} (value: ${value}) should be shorter than ${field.validation.maxLength}"`, moment().format('YYYY-MM-DD')])
                }
            }

            if ( field.validation && field.validation.isUnique ) {
                const isUniqueResult = isUnique( value, field.key, index, videos, field.transform)
                if ( isUniqueResult.success === false  && isUniqueResult.errorMessage ) {
                    errors.push([video.title, field.header, isUniqueResult.errorMessage, moment().format('YYYY-MM-DD')])
                }
            }

            if (field.validation && field.validation.allowedValues){
                if (! field.validation.allowedValues.includes( value ) ) {
                    errors.push([video.title, field.header, `"${field.key} (value: ${value}) is not allowed"`, moment().format('YYYY-MM-DD')])
                }
            }

            if (field.validation && field.validation.lowerThan){
                if (value > field.validation.lowerThan) {
                    errors.push([video.title, field.header, `"${field.key} (value: ${value}) should be lower than ${field.validation.lowerThan}`, moment().format('YYYY-MM-DD')])
                }
            }

            if (field.skipOutput) return
            
            row.push(value)
        })

        return row;
        
    })

    return {
        content: [header, ...content], 
        errors: [...errors],
    }
}

export const generateXML = (master: XmlOutputDefinition, videos: VideoModel[]) => {

    const root =  create({ version: "1.0", encoding: "UTF-8" })
        .ele("rss", {
            ...master.namespaces
        });
    const errors: any[][] = [];

    addNodes(root, master.channel_tree, videos[0] )

    videos.forEach(video => {
        const item = root.ele('item')
        addNodes(item, master.item_tree, video)
    })

    return {
        content: root.end({ prettyPrint: true }), 
        errors: [...errors],
    }
}

const addNodes = (parentNode: XMLBuilder, masterFields: XmlNodeDefinition[], video: VideoModel) => {
    
    masterFields.forEach(masterField => {
        addSingleNode(parentNode, masterField, video)
    });

    return parentNode
}

const addSingleNode =  (parentNode: XMLBuilder, masterField: XmlNodeDefinition, video: VideoModel) => {
    const nodeAttributes: Record<string, string> = {};

    if (masterField.att) {
        for (const [attributeName, attribute] of Object.entries(masterField.att)) {
            nodeAttributes[attributeName] =  getValue(attribute, video) || ""
        }
    }

    const newNode = parentNode.ele( 
        masterField.tag,
        nodeAttributes
    )

    if (masterField.text) newNode.txt( getValue(masterField.text, video) || "")
    if (masterField.children){
        addNodes(newNode, masterField.children, video)
    }

}

const getValue =  (masterField: ValueDefinition, video: VideoModel) => {
    const errors: any[][] = [];
    const field: ValueDefinition = JSON.parse(JSON.stringify(masterField))
    let value = resolveDefault(field.defaultValue)
    let data: any = video

    const subFieldsArray = field.key.split("_") 

    while ( subFieldsArray.length > 1 && data){
        data = data[subFieldsArray[0]]
        subFieldsArray.shift()
        field.key = subFieldsArray[0]
    }

    // Here the value gets assigned
    if (field.key && data && data[field.key] && data[field.key] != '') {
        if (field.transform) {
            value = transform(data[field.key], field.transform.type, field.transform.from, field.transform.to, field.transform.using?.map(useField => (video as any)[useField]))
        }
        else {
            value = data[field.key]
        }
    }

    // Add validations
    const isRequiredField = field.validation && field.validation.required
    const isConditionallyRequiredField = field.validation && field.validation.requiredIfField && !!(video as any)[field.validation.requiredIfField] /* Fix: a missing field (movies have no series) no longer counts as filled */

    if ( isRequiredField || isConditionallyRequiredField ) {
        const validationOutput: validationOutputType = isRequired( value )
        if (!validationOutput.success) {
            const errorMessage = isConditionallyRequiredField && field.validation ? (
                validationOutput.errorMessage + `. This field is required because the field ${field.validation.requiredIfField} is not empty`
            ) : (
                validationOutput.errorMessage
            )

            errors.push([video.title, field.header, errorMessage, moment().format('YYYY-MM-DD')])
        }
    }

    if (field.validation && field.validation.format) {
        const validationOutput: validationOutputType = isFormated( value, field.validation.format )
        if (!validationOutput.success) {
            errors.push([video.title, field.header, validationOutput.errorMessage, moment().format('YYYY-MM-DD')])
        }
    }

    if ( field.validation && field.validation.futureDate ) {
        const isBeforeThanResult = isBeforeThan( value, moment().format('YYYY-MM-DD') )

        if ( isBeforeThanResult.success ) {
            errors.push([video.title, field.header, `"${field.key} (value: ${value}) should be in the future"`, moment().format('YYYY-MM-DD')])
        }
    }

    if ( field.validation && field.validation.maxLength ) {
        if ( !noLongerThan( value, field.validation.maxLength ) ) {
            errors.push([video.title, field.header, `"${field.header} (value: ${value}) should be shorter than ${field.validation.maxLength}"`, moment().format('YYYY-MM-DD')])
        }
    }

    if (field.validation && field.validation.allowedValues){
        if (! field.validation.allowedValues.includes( value ) ) {
            errors.push([video.title, field.header, `"${field.key} (value: ${value}) is not allowed"`, moment().format('YYYY-MM-DD')])
        }
    }

    void errors
    return fillLinks(value, video) || undefined
}

const transform = (value: string, type: string, from: string, to: string, using: string[] = []) => {
    if (type === "number") {
        return transformNumber(value, from, to)
    }
    if (type === 'date') {
        return transformDate(value, from, to)
    }
    else if (type === 'territory') {
        return transformTerritory(value, from, to)
    }
    else if (type === 'type') {
        const belongsToSeries = using.length > 0 && using[0] != ''
        return transformTypeFn(value, from, to, belongsToSeries)
    }
    else if (type === 'ratingSource') {
        return transformRatingSource(value, from, to)
    }
    else if (type == 'ratingValue'){
        return transformRatingValue(value, from, to, using)
    }
    else if (type === 'adBreaks') {
        return transformAdBreaks(value, from, to)
    }
    else if (type === 'duration') {
        return transformDuration(value, from, to)
    }
    else if (type === 'string') {
        return transformString(value, from, to)
    }
    else if ( type === 'uuid' ) {
        return transformUUID(value, from, to, using)
    }
    else if (type === 'genre') {
        return transformGenre(value, from, to)
    }
    else if (type == 'startDate') {
        return transformStartDate(value, from, to, using)
    }
    else if (type === 'period' || type === 'rights') {
        return transformPeriod(value, to, using[0])
    }

    return value;
}

const transformNumber = (value: string, from: string, to:string) => {
    const num = Number (value)

    if (!num) return value

    if (from=== "year" && to === "season"){
        if (num > 2000) return num - 2000
    }

    return value
}

const transformDate = (date: string, from: string, to: string) => {
    return moment(date, from).format(to)
}

// Fix: availability windows. Amazon: "2026-07-01T00:00:00Z/2028-07-01T00:00:00Z" (start/end, as in Amazon's sample
// feed); Xumo: "start=...;end=..." (Xumo's RSS template). The old app wrote the end date twice (Amazon) or raw (Xumo).
const transformPeriod = (end: string, to: string, start?: string) => {
    const day = (d: string, time: string) => moment.utc(d, "YYYY-MM-DD").format(`YYYY-MM-DD[T]${time}`) + "Z"
    if (to === "xumoRights") return start ? `start=${day(start, "00:00:00")};end=${day(end, "23:59:59")}` : `end=${day(end, "23:59:59")}`
    return `${start ? day(start, "00:00:00") : moment.utc().format("YYYY-MM-DD[T]00:00:00") + "Z"}/${day(end, "00:00:00")}`
}

const transformTerritory = (territories: string, from: string, to: string) => {
    if ( to == 'WW' ) 
        return territories.includes('WW') ? 'X' : ''

    if ( to == 'US' )
        return territories.includes('US') ? 'X' : ''

    if ( to == 'CA' )
        return territories.includes('CA') ? 'X' : ''

    if ( to == "FutureTodayWW")
        return territories.includes("WW") ? 'Yes' : "No"

    if ( to == "FutureTodayUS")
        return territories.includes("WW") || territories.includes("US") ? 'Yes' : "No"

    if ( to == "FutureTodayCA")
        return territories.includes("WW") || territories.includes("CA")  ? 'Yes' : "No"

    if (to == "FutureTodayOther") {
        const other = [ 
            {
                country: 'United Kingdom', 
                code: 'UK'
            }, 
            {
                country: 'Mexico', 
                code: 'MX'
            }, 
            {
                country: 'Australia', 
                code: 'AU'
            }, 
            {
                country: 'France', 
                code: 'FR'
            }, 
            {
                country: 'Germany', 
                code: 'DE'
            }, 
            {
                country: 'Italy', 
                code: 'IT'
            }, 
            {
                country: 'Brazil', 
                code: 'BR'
            }, 
            {
                country: 'China', 
                code: 'CN'
            }, 
            {
                country: 'India', 
                code: 'IN'
            }, 
            {
                country: 'Poland', 
                code: 'PO'
            }, 
            {
                country: 'Portugal', 
                code: 'PW'
            }, 
            {
                country: 'Spain', 
                code: 'ES'
            }
         ]

        let result = ''
        
        other.forEach( countryObj =>{
            // Fix: the database uses GB (ISO) where the sheet used UK.
            if (territories.includes(countryObj.code) || (countryObj.code === 'UK' && territories.includes('GB'))) {
                if (!result) result = countryObj.country
                else result += ", " + countryObj.country
            }
        })

        return result
    }
        
    if (to == 'plutoAvails') { 
        if (territories.includes('ww')) return 'Worldwide'

        let result = '';

        if (territories.includes('US')) result += 'US & Territories & Possessions, '
        if (territories.includes('CA')) result += "Canada, "
        if (territories.includes('UK')) result += "UK, "
    }

    if (to == 'rokuAvails'){
        const territoriesArr = territories.split(", ")
        if (territoriesArr.includes('WW')) return 'US, CA, GB'
        
        return territoriesArr.filter(ter => ter != "MX" && ter != "BR").map(ter => {
            if (ter == "UK") return "GB"
            return ter
        }).join(', ')
    }

    if (to == 'tubi'){
        if (territories.includes("WW")) return ""
    }

    return territories;
}

const transformTypeFn = (type: string, from: string, to: string, forceSeries: boolean = false) => {
    // Movie, Series, Event
    if (to === 'Roku') {
        if (forceSeries) return 'episode'
        if (type === 'Movie' || type === 'Event') return 'movie'
        if (type === 'Series' || type === 'Show') return 'episode'
    }

    if (to === 'Sling') {
        if (type === 'Movies') return 'Movies'
        else return 'Series'
    }

    if (to === 'Xumo') {
        if (type === 'Movies') return 'Movie'
        if (type === 'Television' || type === 'Podcast') return 'Series'
        if (type === 'Sports') return 'Series'
        else return 'Movies'
    }

    if (to === 'frequencyFormat') {
        if (type === 'Movie') return 'Movie'
        if (type === 'Series' || type === 'Show') return 'Show'
        if (type === 'Sports') return 'Event'
        else return 'Event'
    }

    if (to === 'frequencyType') {
        if (type === 'Movie') return 'Film'
        if (type === 'Series' || type === 'Show') return 'Episode'
        if (type === 'Event') return 'Competitive Match'
    }
    if (to === 'plutoAvails') { 
        // Fix: the tracker's type is "Movie" (the old app only matched "Movies", so movies went out as TV-Season).
        if (type === 'Movie' || type === 'Movies') return 'Film'
        else return "TV-Season"
    }

    return type;
}

const transformRatingSource = (ratingValue: string, from: string, to: string) => {
    const MPAARatings = [ 'G', 'PG', 'PG13', 'PG-13', 'R', 'NC-17', 'NC17'];
    const USA_PRRatings = ['TV-Y','TVY','TV-Y7','TVY7','TV-G','TVG','TV-PG','TVPG','TV-14','TV14','TV-MA','TVMA','NR']

    if (to == "ratingSource") { 
        if ( MPAARatings.includes(ratingValue)) return "MPAA"
        if (USA_PRRatings.includes(ratingValue)) return "USA_PR"
    }

    if (to == "xumoRatingSource"){
        if ( MPAARatings.includes(ratingValue)) return "mpaa"
        if (USA_PRRatings.includes(ratingValue)) return "v-chip"
    }
    
    return ratingValue;
}

const transformRatingValue = (ratingValue: string, from: string, to: string, using: string[]) => {
    if ( to == "TVRating") { 
        if ( ratingValue == "G" ) return "TV-G" 
        if ( ratingValue == "PG" ) return "TV-PG" 
        if ( ratingValue == "PG13" ) return "TV-14" 
        if ( ratingValue == "NR") return "TV-PG"
    }
    if (to == "movieRating") {
        if ( ratingValue == "TV-G" ) return "G" 
        if ( ratingValue == "TV-PG" ) return "PG" 
        if ( ratingValue == "TV-14" ) return "PG13" 
        if ( ratingValue == "NR") return "PG"
    }
    return ratingValue
}

const transformAdBreaks = (adBreaks: string, from: string, to: string) => {
    // Fix: Xumo and Amazon want whole seconds separated by commas, without spaces ("624,1273,1681").
    if (to === 'secondsCsv') return adBreaks.split(', ').map((adBreak: string) => transformDuration(adBreak, from, 'seconds')).join(',')
    return adBreaks.split(', ').map((adBreak: string) => transformDuration(adBreak, from, to)).join(', ')
}

const transformDuration = (value: string, from: string, to: string) => {
    let hours = 0;
    let minutes = 0;
    let seconds = 0;
    let frames = 0;

    if (from == 'HH:mm:ss' || from == 'HH:mm:ss;ff') {
        const durationParts = value.split(':');
        hours = parseInt(durationParts[0], 10);
        minutes = parseInt(durationParts[1], 10);
        seconds = parseInt(durationParts[2].split(";")[0], 10);
        frames = parseInt(durationParts[2].split(";")[1], 10) || 0;
    }
    else if (from == 'min') {
        hours = Math.floor(Number(value) / 60);
        minutes = Math.floor(Number(value) % 60);
    }

    if ( to == 'HH:mm:ss' ) {
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
    if ( to == 'HH:mm:ss;ff' ) {
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')};${String(frames).padStart(2, '0')}`;
    }
    if (to == 'HH:mm:ss.fff') {
        // Fix: frames are 1/30 s, so ;15 is .500 (the old app wrote .050).
        frames = Math.min(999, Math.round(Number(frames) * 1000 / 30));
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(frames).padStart(3, '0')}`;
    }
    if ( to == 'min' ) {
        return (hours * 60 + minutes + seconds / 60).toFixed(2);
    }
    if ( to == 'seconds' ) {
        return (hours * 3600 + minutes * 60 + seconds);
    }

    return value;
}

const transformString = (value: string, from: string, to: string) => {
    if (from === 'filePath' && to === 'fileName') {
        return value.split('/').pop();
    }

    if (from =='csv' && to == '/sv') {
        return value.split(',').map(val => val.trim()).join('/');
    }

    return value;
}

const transformUUID = (value: string, from: string, to: string, using: string[]) => {
    const uuid = value;

    if (from === 'uuid' && to == 'uuid-season') {
        const season = using[0];
        return `${uuid}-${season.padStart(2, '0')}`;
    }

    return value;
}

const transformGenre = (value: string, from: string, to: string) => {
    if (to === 'frequency' || to === "amazonPV") {
        value = value.split(',')[0].trim()
    }

    const masterKey = value.replaceAll(" ", "_")

    // Fix: when the table has no value for this platform (e.g. Tubi), keep the genre instead of leaving it blank.
    if (genresMaster[masterKey]?.[to]) {
        return genresMaster[masterKey][to];
    }

    return value
}

const transformStartDate = (value: string, from:string, to: string, using:string[]) => {
    if (to == 'rokuStartDate') {
        if (using[0] == "Podcast") return moment().format('YYYY-MM-DD')

        return moment().add(60, 'day').format('YYYY-MM-DD')
    }
}

const isRequired = ( value: string ) => {
    if ( value ) return  {success: true};
    return {success: false, errorMessage: `No value provided for required field`};
}

const isFormated = ( value: string, format: string ) => {
    if (!value) return { success: true };

    if (format === 'YYYY-MM-DD' && !moment(value, format, true).isValid()) {
       return {
            success: false,
            errorMessage: `"Invalid date format for date ${value}. Expected format is ${format}"`,
        }
    }

    else if (format === "rokuContentType" && !['movie', 'episode', 'shortForm'].includes(value)) {
        return {
            success: false,
            errorMessage: `"Invalid content type ${value}. Expected values are movie, episode, shortForm"`,
        }
    }

    else if ( format === 'countryCode' && !/^[A-Z]{2}$/.test(value)) {
        return {
            success: false,
            errorMessage: `"Invalid country code ${value}. Expected format is 2 uppercase letters"`,
        }
    }

    else if ( format === 'countryCodes' && !/^[A-Z]{2}(,\s*[A-Z]{2})*$/.test(value)) {
        return {
            success: false,
            errorMessage: `"Invalid country codes ${value}. Expected format is 2 uppercase letters separated by commas"`,
        }
    }

    else if ( format === 'uuid' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
        return {
            success: false,
            errorMessage: `"Invalid UUID ${value}. Expected format is 8-4-4-4-12 hexadecimal characters"`,
        }
    }

    else if ( format === 'wholeNumber' && Number.isInteger(Number(value)) === false) {
        return {
            success: false,
            errorMessage: `"Invalid whole number ${value}. Expected format is a whole number"`,
        }
    }

    else if ( format === "ratingSource" && !['MPAA', 'USA_PR'].includes(value)) {
        return {
            success: false,
            errorMessage: `"Invalid Rating Source: ${value}. Expected values are MPAA, USA_PR, BBFC, CHVRS, CPR, RTC"`,
        }
    }

    else if ( format === "ratingValue" && !['TV-G', 'TV-PG', 'TV-14', 'G', 'PG', 'PG13' ].includes(value)) {
        return {
            success: false,
            errorMessage: `"Invalid Rating Value: ${value}. Expected values are TV-G, TV-PG, TV-14, G, PG, PG13"`,
        }
    }
    else if ( format.includes("adBreaks") ) {
        return areValidAdBreaks(value, format.split('-')[1]);
    }

    return {success: true};

}

const isBeforeThan = ( value: string, threshold: string ) => {
    if (!value) return { success: false }
    if ( value.charAt(0) === '"' ) {
        value = value.substring(1, value.length - 1);
    }
    
    return { success: moment(value).isBefore(threshold) }
}

const noLongerThan = ( value: string, threshold: number ) => {
    if (!value) return { success: true };

    if (value.length <= threshold) {
        return { success: true };
    }

    return {
        success: false,
    }
}

const areValidAdBreaks = ( adBreaks: string, format: string ) => {
    if ( !adBreaks ) return { success: true };

    const errors: string[] = [];
    
    const adBreaksArray = adBreaks.split(', ');
    for ( let i = 0; i < adBreaksArray.length; i++ ) {
        const validation = isValidAdBreak(adBreaksArray[i], format);
        if ( !validation.success && validation.errorMessage ) {
            errors.push(validation.errorMessage);
        }
    }

    return { success: true };
}

const isValidAdBreak = ( adBreak: string, format: string ) => {
    if ( !adBreak ) return { success: true };

    if ( !/^[0-9]+:[0-5][0-9]$/.test(adBreak) ) {
        return {
            success: false,
            errorMessage: `Invalid ad break ${adBreak}. Expected format is mm:ss`,
        }
    }

    return { success: true };
}

const isUnique = ( value: string, key:string, index: number, videos: VideoModel[], transformData?: transformType ) => {
    
    if ( !value ) return { success: true };

    let isUnique = true;
    let i = 0;

    for (i; i < index; i++) {
        const comparingValue = transformData ? transform ( (videos[i] as any)[key], transformData.type, transformData.from, transformData.to, transformData.using?.map(useField => (videos[i] as any)[useField]))
        : (videos[i] as any)[key];

        if (comparingValue === value) {
            isUnique = false;
            break;
        }
    }

    if (isUnique) {
        return { success: true };
    }

    return {
        success: false,
        errorMessage: `"${value} should be unique. Repeated in row ${i + 1}"`,
    }
}
