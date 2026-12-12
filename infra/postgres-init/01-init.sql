-- Test database used by integration tests (dev DB is "tpn").
CREATE DATABASE tpn_test OWNER tpn;
\connect tpn
CREATE EXTENSION IF NOT EXISTS btree_gist;
\connect tpn_test
CREATE EXTENSION IF NOT EXISTS btree_gist;
