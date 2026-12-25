"""Sculpting strokes plotted in sagittal and frontal views, in metres."""
from math import exp


# Start and end of each stroke, width across its axis, and signed depth.
# Overlapping ridges and hollows describe each muscle group on the joined skin.
SIDE = (
    # Scapular spine and the plane break into triceps.
    (.174,.624,.265,.473,.030,.011),
    (.194,.592,.261,.414,.030,.018),
    (.144,.588,.224,.446,.025,-.008),
    (.210,.589,.292,.502,.023,-.005),
    (.257,.509,.252,.392,.021,.009),
    # Costal arch and two subtler rib planes.
    (-.040,.570,.076,.440,.025,.009),
    (-.064,.537,.035,.464,.023,-.006),
    (.041,.564,.126,.431,.022,.006),
    (.077,.549,.159,.438,.014,-.005),
    # Iliac crest, quadriceps, and caudal thigh.
    (-.227,.594,-.152,.605,.024,.010),
    (-.205,.560,-.149,.405,.025,.015),
    (-.246,.552,-.198,.391,.025,.017),
    (-.226,.552,-.175,.421,.013,-.012),
    (-.199,.407,-.324,.223,.016,.010),
    (-.227,.408,-.341,.222,.011,-.005),
    (-.282,.292,-.373,.165,.009,.006),
    # Neck muscles wrapping into the jaw.
    (.303,.768,.238,.583,.021,.013),
    (.322,.791,.296,.624,.014,-.009),
    (.354,.783,.319,.654,.016,.008),
    (.366,.836,.410,.802,.015,.010),
    (.390,.803,.450,.813,.012,-.007),
)


FRONT = (
    (.050,.543,.060,.401,.022,.010),
    (.016,.556,.010,.416,.028,-.009),
    (.076,.560,.091,.421,.020,.008),
    (.017,.752,.029,.635,.015,.006),
    (.033,.751,.053,.632,.012,-.006),
    (.023,.840,.032,.784,.011,.005),
)


def stroke(u,v,mark,exp_fn=exp):
    x,z,xx,zz,width,depth = mark
    dx,dz = xx-x,zz-z
    length = (dx*dx+dz*dz)**.5
    along = ((u-x)*dx+(v-z)*dz)/length**2
    cross = ((u-x)*dz-(v-z)*dx)/length
    return depth*exp_fn(-((along-.5)*2.7)**4-(cross/width)**2)
