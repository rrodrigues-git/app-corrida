# Gera corridas de teste em .FIT (com fit-tool), .GPX e .TCX.
import datetime, math, zipfile, sys
from fit_tool.fit_file_builder import FitFileBuilder
from fit_tool.profile.messages.file_id_message import FileIdMessage
from fit_tool.profile.messages.record_message import RecordMessage
from fit_tool.profile.messages.lap_message import LapMessage
from fit_tool.profile.messages.session_message import SessionMessage
from fit_tool.profile.messages.activity_message import ActivityMessage
from fit_tool.profile.profile_type import FileType, Manufacturer, Sport, Event, EventType

def segments(kind):
    if kind=='intervals':  # 2 km aquec. 6:00, 5x(1 km a 4:30 + 400 m a 7:00), 1.5 km a 6:00
        s=[(2000,360)]
        for i in range(5): s+=[(1000,270),(400,420)]
        s+=[(1500,360)]; return s
    if kind=='test10k': return [(2000,360),(10000,285),(1500,360)]   # teste 10 km a 4:45
    if kind=='easy': return [(8000,365)]
    if kind=='long': return [(14000,370)]

def build(kind, start):
    pts=[]; t=0.0; d=0.0; laps=[]
    for dist,pace in segments(kind):
        lap0=(t,d); hr=lambda p: int(190-(p-250)*0.25)
        speed=1000/pace; end=d+dist
        while d<end-1e-6:
            t+=1; d=min(end,d+speed); pts.append((t,d,hr(pace)))
        laps.append((lap0,(t,d),hr(pace)))
    return pts,laps

def write_fit(kind, start, path):
    pts,laps=build(kind,start)
    b=FitFileBuilder(auto_define=True, min_string_size=50)
    fid=FileIdMessage(); fid.type=FileType.ACTIVITY; fid.manufacturer=Manufacturer.GARMIN.value; fid.product=0; fid.time_created=round(start.timestamp()*1000); fid.serial_number=1234
    b.add(fid)
    recs=[]
    for t,d,h in pts:
        r=RecordMessage(); r.timestamp=round((start.timestamp()+t)*1000); r.distance=d; r.heart_rate=h; r.speed=1.0; recs.append(r)
    b.add_all(recs)
    for (t0,d0),(t1,d1),h in laps:
        l=LapMessage(); l.start_time=round((start.timestamp()+t0)*1000); l.timestamp=round((start.timestamp()+t1)*1000)
        l.total_timer_time=t1-t0; l.total_elapsed_time=t1-t0; l.total_distance=d1-d0; l.avg_heart_rate=h; b.add(l)
    tt,dd=pts[-1][0],pts[-1][1]
    s=SessionMessage(); s.start_time=round(start.timestamp()*1000); s.timestamp=round((start.timestamp()+tt)*1000)
    s.sport=Sport.RUNNING; s.total_timer_time=tt; s.total_elapsed_time=tt; s.total_distance=dd; s.avg_heart_rate=int(sum(p[2] for p in pts)/len(pts)); s.max_heart_rate=max(p[2] for p in pts)
    b.add(s)
    a=ActivityMessage(); a.timestamp=round((start.timestamp()+tt)*1000); a.num_sessions=1; a.total_timer_time=tt; b.add(a)
    b.build().to_file(path)
    return pts

def write_gpx(kind,start,path):
    pts,_=build(kind,start); lat0,lon0=38.70,-9.15; out=['<?xml version="1.0"?><gpx version="1.1" creator="teste" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><type>running</type><trkseg>']
    for t,d,h in pts[::3]:
        lat=lat0+d/111320.0
        ts=(start+datetime.timedelta(seconds=t)).strftime('%Y-%m-%dT%H:%M:%SZ')
        out.append(f'<trkpt lat="{lat:.7f}" lon="{lon0}"><time>{ts}</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>{h}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>')
    out.append('</trkseg></trk></gpx>'); open(path,'w').write(''.join(out))

def write_tcx(kind,start,path):
    pts,laps=build(kind,start); out=['<?xml version="1.0"?><TrainingCenterDatabase><Activities><Activity Sport="Running"><Id>'+start.strftime('%Y-%m-%dT%H:%M:%SZ')+'</Id>']
    for (t0,d0),(t1,d1),h in laps:
        out.append(f'<Lap StartTime="x"><TotalTimeSeconds>{t1-t0}</TotalTimeSeconds><DistanceMeters>{d1-d0}</DistanceMeters><AverageHeartRateBpm><Value>{h}</Value></AverageHeartRateBpm><Track>')
        for t,d,hh in [p for p in pts if t0<p[0]<=t1][::5]:
            ts=(start+datetime.timedelta(seconds=t)).strftime('%Y-%m-%dT%H:%M:%SZ')
            out.append(f'<Trackpoint><Time>{ts}</Time><DistanceMeters>{d:.1f}</DistanceMeters><HeartRateBpm><Value>{hh}</Value></HeartRateBpm></Trackpoint>')
        out.append('</Track></Lap>')
    out.append('</Activity></Activities></TrainingCenterDatabase>'); open(path,'w').write(''.join(out))

UTC=datetime.timezone.utc
write_fit('intervals', datetime.datetime(2026,11,17,18,30,tzinfo=UTC), 'intervals.fit')
write_fit('test10k', datetime.datetime(2026,11,22,9,0,tzinfo=UTC), 'test10k.fit')
write_gpx('easy', datetime.datetime(2026,11,19,7,0,tzinfo=UTC), 'easy.gpx')
write_tcx('long', datetime.datetime(2026,11,29,8,0,tzinfo=UTC), 'long.tcx')
with zipfile.ZipFile('export.zip','w',zipfile.ZIP_DEFLATED) as z:
    z.write('intervals.fit','activity_123.fit')
with zipfile.ZipFile('bulk.zip','w',zipfile.ZIP_DEFLATED) as z:
    z.write('export.zip','DI_CONNECT/UploadedFiles_Part1.zip'); z.write('easy.gpx','x/easy.gpx')
print('ok')
