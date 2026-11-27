import csv, io, re, os, glob, sys
import pandas as pd
ROOT=sys.argv[1] if len(sys.argv)>1 else 'data/ps03'
def clean(v):
    v=(v or '').strip()
    if len(v)>=2 and v[0]=="'" and v[-1]=="'": v=v[1:-1]
    return v.strip()
def num(v):
    v=clean(v)
    if re.fullmatch(r'91\d{10}',v): return v[2:]
    return v
def read(path):
    raw=open(path,encoding='utf-8',newline='').read()
    lines=raw.splitlines()
    op=None
    if lines[0].startswith('BHARTI'): op='airtel'
    elif lines[0].startswith('Ticket Number'): op='jio'
    elif lines[0].startswith('---'): op='vi'
    hi=[i for i,l in enumerate(lines) if l.startswith(('Target No','Target / A Party','Target /A PARTY'))][0]
    body=lines[hi:]
    rows=list(csv.reader(body))
    hdr=rows[0]; out=[]
    for k,r in enumerate(rows[1:],start=hi+2):
        if not r or all(not c.strip() for c in r): continue
        if r[0].startswith(('---','""','This is','Disclaimer','CALL_FORWARD','LRN :','Note :')) or r[0]=='': continue
        r=r[:len(hdr)]+['']*(len(hdr)-len(r))
        out.append(dict(zip(hdr,r),_line=k))
    return op,hdr,out,lines[:hi]
def norm(path):
    op,hdr,rows,banner=read(path)
    rel=os.path.relpath(path,ROOT)
    recs=[]
    for i,r in enumerate(rows,1):
        if op=='airtel':
            a,ct,b,d,t,du=r['Target No'],r['Call Type'],r['B Party No'],r['Date'],r['Time'],r['Dur(s)']
            c1,c2=r['First CGI'],r['Last CGI']; imei,imsi=r['IMEI'],r['IMSI']; svc=r['Service Type']
            dd=clean(d); dt=pd.to_datetime(dd+' '+t,format='%d/%m/%Y %H:%M:%S',errors='coerce')
        elif op=='jio':
            a,ct,b,d,t,du=r['Target / A Party Number'],r['Call Type (In/Out)'],r['B Party Number'],r['Call Date'],r['Call Time'],r['Call Duration']
            c1,c2=r['First Cell ID'],r['Last Cell ID']; imei,imsi=r['IMEI'],r['IMSI']; svc=r['Service Type (Voice/SMS)']
            dt=pd.to_datetime(clean(d)+' '+t,format='%d/%m/%Y %H:%M:%S',errors='coerce')
        else:
            a,ct,b,d,t,du=r['Target /A PARTY NUMBER'],r['CALL_TYPE'],r['B PARTY NUMBER'],r['Call date'],r['Call Initiation Time'],r['Call Duration']
            c1,c2=r['First Cell Global Id'],r['Last Cell Global Id']; imei,imsi=r['IMEI'],r['IMSI']; svc=r['Service Type']
            dt=pd.to_datetime(clean(d)+' '+t,format='%d-%m-%Y %H:%M:%S',errors='coerce')
        ctl=clean(ct).lower()
        dirn={'in':'IN','incoming':'IN','smt':'IN','vdo-in':'IN','in-cc':'IN','out':'OUT','outgoing':'OUT','smo':'OUT','vdo-out':'OUT','out-cc':'OUT','fow':'FWD','frw':'FWD'}.get(ctl,ctl)
        s=clean(svc).lower()
        kind='SMS' if (s in('sms','a2p','p2p') or ctl in('smt','smo')) else ('VIDEO' if 'vdo' in ctl or s=='video' else 'VOICE')
        c1=clean(c1); c2=clean(c2)
        recs.append(dict(file=rel,op=op,row=i,line=r['_line'],a=num(a),b=num(b),dir=dirn,kind=kind,ts=dt,dur=pd.to_numeric(clean(du),errors='coerce'),
             cell=c1 if c1 not in('404-70--','-','') else '',cell2=c2,imei=clean(imei),imsi=clean(imsi),raw_ct=clean(ct)))
    return pd.DataFrame(recs)

SUBJ={'9001472836':'S1','7340512998':'S2','9784031562':'S3','9667204418':'S4','9799163240':'S5','6377912045':'S6','9829563104':'V'}
KEY=['a','b','dir','kind','ts','dur','cell','imei']
def load_all():
    fs=sorted(glob.glob(ROOT+'/0[25]_*/*/*.csv'))
    return pd.concat([norm(f) for f in fs],ignore_index=True)
def facts(df):
    out={}
    good=df[~df.file.str.contains('received copy')]
    cdr=good[good.file.str.startswith('02_cdr')]
    out['rows_per_file']=df.groupby('file').size().to_dict()
    out['s6_extra_duplicates']=int(cdr[cdr.file.str.contains('6377912045_4097')].duplicated(KEY).sum())
    s1=cdr[cdr.a=='9001472836']
    out['s1_part_overlap']=len(s1[s1.file.str.endswith('_1.csv')].merge(s1[s1.file.str.endswith('_2.csv')],on=KEY))
    u=cdr.drop_duplicates(KEY); v=u[u.kind!='SMS']
    out['hub_voice_records']={SUBJ[n]:int(((v.a==n)&(v.b=='9772650381')).sum()) for n in list(SUBJ)[:6]}
    pairs={}
    for n in SUBJ:
        for m in SUBJ:
            if n<m:
                c=int(((v.a==n)&(v.b==m)).sum())
                if c: pairs[SUBJ[n]+'-'+SUBJ[m]]=c
    out['subject_pairs']=pairs
    chg={}
    for n in list(SUBJ)+['7023849156','9785517093']:
        g=u[u.a==n].sort_values('ts')
        if g.empty: continue
        g=g[(g.imei!=g.imei.shift())]
        chg[n]=[(str(r.ts),r.imei,r.imsi) for r in g.itertuples()]
    out['handset_sequences']=chg
    cm=pd.read_csv(ROOT+'/04_reference/cell_master.csv',dtype=str)
    used=set(good.cell[good.cell!=''])
    out['cells_missing_from_master']=sorted(c for c in used if c not in set(cm.cell_id))
    td=good[good.file.str.startswith('05')].copy()
    site={f:cm.set_index('cell_id').site_name.get(td[td.file==f].cell.mode()[0],'?') for f in td.file.unique()}
    td['site']=td.file.map(site)
    pres=td.groupby('a').site.agg(lambda s: sorted(set(s)))
    out['numbers_at_all_three_dump_sites']=sorted(pres[pres.map(len)==3].index)
    out['dump_rows']=len(td)
    return out
if __name__=='__main__':
    import json
    print(json.dumps(facts(load_all()),indent=1,default=str))
