"""Layout registry: every operator export layout ANIK reads, as data.

A layout says which operator and record type it is, which header columns identify it, and which original column fills
each normalised field. Column names are matched after `norm()` (case, spaces and punctuation ignored), so a trailing
space or a changed capital does not break a layout. The detector (detect.py) scores every layout against the first
64 KB of a file; the engine (engine.py) turns the chosen layout into one DuckDB query.

Codes follow the organisers' index: AIRTEL26 is Airtel's 26-column call record, DOT22 the 22-column DoT format that
Jio and Vodafone Idea both use, and so on. Layouts the index marks "?" get a code of their own here (JIO30, AIRTEL18).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

CDR, TOWER, IPDR = "cdr", "tower", "ipdr"

# Every date and time shape seen in the sample, day first. Month first is never tried: an officer chooses it on the
# mapping screen when a file needs it.
DMY = ("%d/%m/%Y %H:%M:%S", "%d-%m-%Y %H:%M:%S", "%d-%b-%Y %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y/%m/%d %H:%M:%S",
       "%d/%m/%Y %H:%M", "%d-%m-%Y %H:%M", "%d.%m.%Y %H:%M:%S", "%d/%m/%y %H:%M:%S", "%d-%b-%y %H:%M:%S")
MDY = ("%m/%d/%Y %H:%M:%S", "%m-%d-%Y %H:%M:%S", "%m/%d/%Y %H:%M", "%Y-%m-%d %H:%M:%S")


def norm(h: str) -> str:
    """Header name for matching: lower case, letters and digits only, single spaces."""
    return re.sub(r"[^a-z0-9]+", " ", (h or "").replace("﻿", "").lower()).strip()


@dataclass(frozen=True)
class Layout:
    code: str
    operator: str  # Airtel, Jio, Vodafone Idea, BSNL
    family: str  # cdr (call records and tower dumps) or ipdr
    label: str
    signature: tuple[str, ...]  # header columns that must all be present (original names)
    fields: dict[str, tuple[str, ...]]  # normalised field -> original column names, first present wins
    banner: tuple[str, ...] = ()  # banner patterns that raise the score
    filename: str = ""  # file name pattern that raises the score
    columns: int | None = None  # the usual column count
    formats: tuple[str, ...] = DMY
    tz: str = "IST"  # UTC layouts are converted to IST on import
    party_ab: bool = False  # calling / called columns instead of target / other (DOT15)
    notes: str = ""

    def cols(self, header: list[str], fld: str) -> list[int]:
        """Every original column present in the header that can fill a field (IPv4 and IPv6 address columns, say)."""
        names = [norm(h) for h in header]
        return [names.index(norm(w)) for w in self.fields.get(fld, ()) if norm(w) in names]

    def col(self, header: list[str], fld: str) -> int | None:
        """Index of the original column that fills a normalised field, or None."""
        names = [norm(h) for h in header]
        for want in self.fields.get(fld, ()):
            w = norm(want)
            if w in names:
                return names.index(w)
        return None


@dataclass
class Detected:
    layout: Layout | None
    score: float
    header_line: int  # 1-based physical line of the header row
    header: list[str]
    kind: str  # cdr, tower or ipdr
    request: str  # number, imei, cell, ip
    meta: dict[str, str] = field(default_factory=dict)
    declared_total: int | None = None
    period: tuple[str, str] | None = None
    encoding: str = "utf-8"
    candidates: list[tuple[str, float]] = field(default_factory=list)


DOT_CDR_VI: dict[str, tuple[str, ...]] = {
    "target": ("Target /A PARTY NUMBER",), "other": ("B PARTY NUMBER",), "direction": ("CALL_TYPE",), "service": ("Service Type",),
    "date": ("Call date",), "time": ("Call Initiation Time",), "duration": ("Call Duration",), "bts_first": ("First BTS Location",),
    "cell_first": ("First Cell Global Id",), "cell_last": ("Last Cell Global Id",), "imei": ("IMEI",), "imsi": ("IMSI",),
    "lrn_operator": ("Translation of LRN",), "roaming": ("Roaming Network/Circle",), "connection": ("Type of Connection",),
}

LAYOUTS: tuple[Layout, ...] = (
    Layout("AIRTEL26", "Airtel", CDR, "Airtel call records (26 columns)",
           ("Target No", "Call Type", "B Party No", "Date", "Time", "Dur(s)", "First CGI"),
           {"target": ("Target No",), "other": ("B Party No",), "direction": ("Call Type",), "service": ("Service Type",), "date": ("Date",), "time": ("Time",),
            "duration": ("Dur(s)",), "latlon": ("First CGI Lat/Long",), "cell_first": ("First CGI",), "cell_last": ("Last CGI",), "imei": ("IMEI",), "imsi": ("IMSI",),
            "lrn_operator": ("LRN TSP-LSA",), "roaming": ("Roam Nw",), "connection": ("TOC",)},
           banner=(r"BHARTI AIRTEL", r"Call Details of"), filename=r"^(\d{10}(_\d+)?|404_\d+_\d+_\d+_\d+.*)\.csv$", columns=26),
    Layout("AIRTEL28", "Airtel", IPDR, "Airtel internet sessions (IPDR, 28 columns)",
           ("MSISDN_userID", "Session_Start_Time", "Source_Public_Port"),
           {"target": ("MSISDN_userID",), "imei": ("IMEI",), "imsi": ("IMSI",), "bytes_down": ("Downlink_Vol",), "bytes_up": ("Uplink_Vol",),
            "start": ("Session_Start_Time",), "end": ("Session_End_Time",), "roaming": ("Roaming_Circle",), "public_ip": ("Source_Public_IPv4", "Source_Public_IPv6"),
            "public_port": ("Source_Public_Port",), "dest_ip": ("Destination_IP4", "Destination_IP6"), "dest_port": ("Destination_Port",),
            "private_ip": ("Source_Private_IPV4",), "private_port": ("Source_Handset_Port",), "duration": ("Duration",), "apn": ("Access_Point_Name",),
            "cell_first": ("CGI",), "lat": ("CGI Latitude",), "lon": ("CGI Longitude",), "rat": ("2g/4g/5g",), "connection": ("Pre_Post",)},
           banner=(r"BHARTI AIRTEL", r"Dynamic IPDR OF", r"PUBLIC IP", r"PRIVATE IP"), filename=r"^(IP |phone_number_|public_ip|private_ip|\d{10} )", columns=28),
    Layout("AIRTEL18", "Airtel", IPDR, "Airtel data sessions by private IP (18 columns)",
           ("Mobile No.", "IP Address", "Session Start Time", "Session End Time"),
           {"target": ("Mobile No.",), "public_ip": ("IP Address", "IP"), "private_ip": ("IP",), "imei": ("IMEI",), "imsi": ("IMSI",), "bytes_down": ("Downlink Vol",),
            "bytes_up": ("Uplink Vol",), "start": ("Session Start Time",), "end": ("Session End Time",), "roaming": ("Roaming Circle",), "rat": ("2g/4g/5g",),
            "cell_first": ("CGI",), "lat": ("CGI Latitude",), "lon": ("CGI Longitude",), "connection": ("Pre/Post",)},
           banner=(r"BHARTI AIRTEL", r"GPRS OF PRIVATE IP"), filename=r"^private_ip", columns=18,
           notes="Marked '?' in the organisers' index: Airtel's GPRS report for a private IPv6 address."),
    Layout("DOT22", "Vodafone Idea", CDR, "Vodafone Idea call records (22 columns)",
           ("Target /A PARTY NUMBER", "CALL_TYPE", "B PARTY NUMBER", "Call date", "Call Initiation Time"), DOT_CDR_VI,
           banner=(r"Vodafone Idea", r"Report Type :- (Main CDR|ALLINDIA)"), filename=r"_INC\d+", columns=22,
           notes="Includes the __Voice and _CH_1_1_H exports and the fixed-dash banners."),
    Layout("DOT22", "Jio", CDR, "Jio call records (22 columns)",
           ("Target / A Party Number", "Call Type (In/Out)", "B Party Number", "Call Date", "Call Time"),
           {"target": ("Target / A Party Number",), "other": ("B Party Number",), "direction": ("Call Type (In/Out)",), "service": ("Service Type (Voice/SMS)",),
            "date": ("Call Date",), "time": ("Call Time",), "duration": ("Call Duration",), "bts_first": ("First BTS Location-Address",), "cell_first": ("First Cell ID",),
            "cell_last": ("Last Cell ID",), "imei": ("IMEI",), "imsi": ("IMSI",), "lrn_operator": ("LRN Operator Name with LSA",), "roaming": ("Roaming Circle Name",),
            "connection": ("Type of Connection",)},
           banner=(r"Ticket Number", r"Input Value"), filename=r"^(LEA\d+_VVM_|\d{10}\.csv)", columns=22,
           notes="With and without the subscriber block (name, address) above the header."),
    Layout("DOT15", "Jio", CDR, "Jio call records (15 columns)",
           ("Calling Party Telephone Number", "Called Party Telephone Number", "Call Date", "Call Time"),
           {"calling": ("Calling Party Telephone Number",), "called": ("Called Party Telephone Number",), "direction": ("Call Type",), "service": ("Call Type",),
            "date": ("Call Date",), "time": ("Call Time",), "duration": ("Call Duration",), "cell_first": ("First Cell ID",), "cell_last": ("Last Cell ID",),
            "imei": ("IMEI",), "imsi": ("IMSI",), "roaming": ("Roaming Circle Name",), "lrn": ("LRN Called No",)},
           banner=(r"Ticket Number", r"Input Value"), filename=r"^(LEA\d+_VVM_|\d{10}\.csv)", columns=15, party_ab=True),
    Layout("BSNL22_XLQ", "BSNL", CDR, "BSNL call records (22 columns)",
           ("Target/A-Party Number", "Call_Type", "B_Party Number", "Call_Date", "Call_Initiation_Time(CIT)"),
           {"target": ("Target/A-Party Number",), "other": ("B_Party Number",), "direction": ("Call_Type",), "service": ("Service_Type",), "date": ("Call_Date",),
            "time": ("Call_Initiation_Time(CIT)",), "duration": ("Call_Duration",), "bts_first": ("First_Cell_Desc",), "cell_first": ("First_Cell_id",),
            "cell_last": ("Last_Cell_ID",), "imei": ("IMEI",), "imsi": ("IMSI",), "lrn_operator": ("LRN_DESCRIPTION",), "roaming": ("Circle_NW",),
            "connection": ("Type_Of_Conn",)},
           banner=(r"Search Criteria", r"Search Value"), filename=r"^\d+_[0-9A-F]{16}_", columns=22),
    Layout("DOT35", "Jio", IPDR, "Jio internet sessions (IPDR, 35 columns)",
           ("Landline/MSISDN/MDN/Leased Circuit ID for Internet Access", "Translated IP Address", "DATE of Destination IP transaction (dd/MM/yyyy)", "Protocol"),
           {"name": ("Name of Person/Organization",), "target": ("Landline/MSISDN/MDN/Leased Circuit ID for Internet Access",), "src_ip": ("Source IP Address",),
            "src_port": ("Source Port",), "nat_ip": ("Translated IP Address",), "nat_port": ("Translated Port",), "dest_ip": ("Destination IP Address",),
            "dest_port": ("Destination Port",), "date": ("Start Date of Public IP Address allocation (dd/mm/yyyy)",), "time": ("IST Start Time of Public IP address allocation (hh:mm:ss)",),
            "end_date": ("End Date of Public IP address allocation (dd/mm/yyyy)",), "end_time": ("IST End Time of Public IP address allocation (hh:mm:ss)",),
            "imei": ("Source MAC-ID Address/Other device Identification number",), "imsi": ("IMSI",), "apn": ("Access Point Name",), "cell_first": ("First CELL ID",),
            "cell_last": ("Last CELL ID",), "duration": ("Session Duration (Seconds)", "Session Duration"), "bytes_up": ("Data Volume Up Link",),
            "bytes_down": ("Data Volume Down Link",), "roaming": ("Roaming Circle",), "protocol": ("Protocol",)},
           banner=(), filename=r"^\d{8,10}_\d{8,10}_\d+_\d+\.csv$", columns=35),
    Layout("DOT31", "Jio", IPDR, "Jio internet sessions (IPDR, 31 columns)",
           ("Landline/MSISDN/MDN/Leased Circuit ID for Internet Access", "Translated IP Address", "TIME1 (dd/MM/yyyy HH:mm:ss)"),
           {"name": ("Name of Person/Organization",), "target": ("Landline/MSISDN/MDN/Leased Circuit ID for Internet Access",), "src_ip": ("Source IP Address",),
            "src_port": ("Source Port",), "nat_ip": ("Translated IP Address",), "nat_port": ("Translated Port",), "dest_ip": ("Destination IP Address",),
            "dest_port": ("Destination Port",), "date": ("Start Date of Public IP Address allocation (dd/mm/yyyy)",), "time": ("IST Start Time of Public IP address allocation (hh:mm:ss)",),
            "end_date": ("End Date of Public IP address allocation (dd/mm/yyyy)",), "end_time": ("IST End Time of Public IP address allocation (hh:mm:ss)",),
            "imei": ("Source MAC-ID Address/Other device Identification number",), "imsi": ("IMSI",), "apn": ("Access Point Name",), "cell_first": ("First CELL ID",),
            "cell_last": ("Last CELL ID",), "duration": ("Session Duration",), "bytes_up": ("Data Volume Up Link", "Data Volume Up LinkData"),
            "bytes_down": ("Data Volume Down Link", "Volume Down Link"), "roaming": ("Roaming Circle",)},
           banner=(), filename=r"(CELL ID_IPDR|IPV6_IPDR)", columns=31),
    Layout("JIO30", "Jio", IPDR, "Jio internet sessions without subscriber columns (30 columns)",
           ("Landline/MSISDN/MDN/Leased Circuit ID for Internet Access", "Translated IP Address", "Protocol"),
           {"target": ("Landline/MSISDN/MDN/Leased Circuit ID for Internet Access",), "src_ip": ("Source IP Address",), "src_port": ("Source Port",),
            "nat_ip": ("Translated IP Address",), "nat_port": ("Translated Port",), "dest_ip": ("Destination IP Address",), "dest_port": ("Destination Port",),
            "date": ("Start Date of Public IP Address allocation (dd/mm/yyyy)",), "time": ("IST Start Time of Public IP address allocation (hh:mm:ss)",),
            "end_date": ("End Date of Public IP address allocation (dd/mm/yyyy)",), "end_time": ("IST End Time of Public IP address allocation (hh:mm:ss)",),
            "imei": ("Source MAC-ID Address/Other device Identification number",), "imsi": ("IMSI",), "apn": ("Access Point Name",), "cell_first": ("First CELL ID",),
            "cell_last": ("Last CELL ID",), "duration": ("Session Duration (Seconds)",), "bytes_up": ("Data Volume Up Link",), "bytes_down": ("Data Volume Down Link",),
            "roaming": ("Roaming Circle",), "protocol": ("Protocol",)},
           banner=(), filename=r"^\d{8,10}_\d{8,10}_\d+_\d+\.csv$", columns=30,
           notes="Marked '?' in the organisers' index: the DOT35 layout without the five subscriber columns."),
    Layout("VIL27", "Vodafone Idea", IPDR, "Vodafone Idea internet sessions (IPDR, 27 columns)",
           ("SR.NO.", "MSISDN", "Source IP", "Translated IP", "Session Start date & time"),
           {"target": ("MSISDN",), "imsi": ("IMSI",), "imei": ("IMEI",), "src_ip": ("Source IP",), "src_port": ("Source Port",), "dest_ip": ("Destination IP",),
            "dest_port": ("Destination Port",), "nat_ip": ("Translated IP",), "nat_port": ("Translated Port",), "bts_first": ("First Cell ID-Name/Location",),
            "start": ("Session Start date & time",), "end": ("Session End date & time",), "duration": ("Duration in sec",), "bytes_up": ("Data Volume Uplink",),
            "bytes_down": ("Data Volume Downlink",), "apn": ("Access Point Name",), "cell_first": ("CGI-ld", "CGI-Id"), "rat": ("RAT",)},
           banner=(r"VIL Call Data Records", r"Report Type:-"), filename=r"_INC\d+", columns=27),
    Layout("VIL18_GPRS", "Vodafone Idea", IPDR, "Vodafone Idea data sessions (GPRS report, 18 columns)",
           ("Target /A PARTY NUMBER", "Call date", "IP Address", "APN", "Data Uplink Volume"),
           {"target": ("Target /A PARTY NUMBER",), "date": ("Call date",), "time": ("Call Initiation Time",), "duration": ("Call Duration",), "bts_first": ("First BTS Location",),
            "cell_first": ("First Cell Global Id",), "imei": ("IMEI",), "imsi": ("IMSI",), "public_ip": ("IP Address",), "apn": ("APN",), "bytes_up": ("Data Uplink Volume",),
            "bytes_down": ("Data Downlink Volume",), "rat": ("RAT",), "roaming": ("Roaming Network/Circle",), "connection": ("Type of Connection",)},
           banner=(r"Vodafone Idea", r"GPRS Report"), filename=r"_INC\d+", columns=18),
)

BY_CODE: dict[tuple[str, str], Layout] = {(x.code, x.operator): x for x in LAYOUTS}

# Generic aliases for a file whose layout is unknown: proposed on the mapping screen, never applied without an officer.
ALIASES: dict[str, tuple[str, ...]] = {
    "target": ("target", "a party", "msisdn", "mobile no", "calling number", "subscriber", "target no", "a number"),
    "other": ("b party", "called number", "other party", "b number", "b party no", "dialled"),
    "direction": ("call type", "direction", "in out", "call direction"),
    "service": ("service", "service type", "type of service"),
    "date": ("date", "call date", "start date"),
    "time": ("time", "call time", "start time", "initiation time"),
    "start": ("start time", "date time", "session start", "event time"),
    "end": ("end time", "session end"),
    "duration": ("duration", "dur", "call duration", "seconds"),
    "cell_first": ("first cell", "cell id", "first cgi", "cgi", "cell global id"),
    "cell_last": ("last cell", "last cgi"),
    "imei": ("imei", "device id"),
    "imsi": ("imsi",),
    "lrn_operator": ("lrn operator", "operator", "translation of lrn", "lrn description"),
    "roaming": ("roaming", "circle"),
    "public_ip": ("public ip", "translated ip", "nat ip", "ip address"),
    "public_port": ("public port", "translated port", "nat port"),
    "private_ip": ("private ip", "source ip", "handset ip"),
    "private_port": ("source port", "private port", "handset port"),
    "dest_ip": ("destination ip", "dest ip"),
    "dest_port": ("destination port", "dest port"),
    "bytes_up": ("uplink", "up link", "upload"),
    "bytes_down": ("downlink", "down link", "download"),
    "apn": ("apn", "access point"),
}

# Normalised fields, in the order the normalised view shows them. Hidden ones stay in the row detail.
CDR_FIELDS = ("target", "other", "direction", "service", "start", "duration", "cell_first", "cell_last", "imei", "imsi", "lrn_operator", "roaming")
IPDR_FIELDS = ("target", "public_ip", "public_port", "private_ip", "private_port", "dest_ip", "dest_port", "start", "end", "bytes_up", "bytes_down", "cell_first", "imei", "apn")
