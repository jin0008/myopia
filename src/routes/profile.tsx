import { useNavigate } from "react-router";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
// TopDiv removed - using custom PageWrapper
import { PasswordInput } from "../components/PasswordInput";
import { UserContext } from "../App";
import NotLoggedIn from "../components/not_logged_in";
import {
  getCountryList,
  getEthnicityList,
  getInstrumentList,
} from "../api/static";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TextInput } from "../components/input";
import {
  updateProfessional,
  updateProfessionalHospital,
} from "../api/healthcare_professional";
import { PrimaryButton, PrimaryNagativeButton, BlackButton, DangerButton } from "../components/button";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material";
import {
  deleteMember,
  editMember,
  getHospitalList,
  getMembers,
  updateMyHospitalNameKo,
} from "../api/hospital";
import {
  getAlertRecipients,
  addAlertRecipient,
  deleteAlertRecipient,
} from "../api/alert_recipient";
import styled from "styled-components";
import Edit from "@mui/icons-material/Edit";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import {
  addGoogleAuth,
  addPasswordAuth,
  changePassword,
  PASSWORD_RULE,
  deleteAccount,
  editSelf,
  removeGoogleAuth,
  removePasswordAuth,
} from "../api/auth";
import { GoogleLogin } from "@react-oauth/google";
import { professionalRoleList, MOBILE_MEDIA } from "../lib/constants";
import HospitalSelector from "../components/hospital_selector";
import { hospitalDisplayName } from "../lib/hospitalName";
import { useLanguage } from "../lib/language_context";
import HospitalNameKoEditor from "../components/hospital_name_ko_editor";
import { Reactive } from "../components/reactive";

const PageWrapper = styled.div`
  max-width: 1100px;
  margin: 0 auto;
  padding: 60px 24px 100px;

  @media ${MOBILE_MEDIA} {
    padding: 32px 16px 60px;
  }
`;

const PageTitle = styled.h1`
  font-size: 2.5rem;
  font-weight: 700;
  color: #1d1d1f;
  margin-bottom: 4px;

  &::after {
    content: "";
    display: inline-block;
    width: 10px;
    height: 10px;
    background-color: #00B167;
    border-radius: 50%;
    margin-left: 4px;
    vertical-align: super;
    font-size: 0.5em;
  }

  @media ${MOBILE_MEDIA} {
    font-size: 2rem;
  }
`;

const UserIdText = styled.p`
  font-size: 14px;
  color: #86868b;
  margin-bottom: 32px;

  span {
    color: #00B167;
    font-weight: 500;
  }
`;

const SettingsGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;

  @media ${MOBILE_MEDIA} {
    grid-template-columns: 1fr;
  }
`;

const ChangeTypeLink = styled.button`
  background: none;
  border: 0;
  padding: 0;
  margin: -4px 0 16px;
  color: #1f5f8b;
  font-weight: 600;
  font-size: 14px;
  cursor: pointer;
  font-family: inherit;
`;

export default function Profile() {
  const { user } = useContext(UserContext);
  const navigate = useNavigate();
  if (user == null) return <NotLoggedIn />;

  return (
    <PageWrapper>
      <PageTitle>User Profile</PageTitle>
      {/* 사용자 유형(일반사용자·의료인·안경처방전) 바꾸기. 처방전을 쓰는 의료인은 위쪽 버튼 자리가 '안경처방전'이라 여기로 옮겼다. */}
      <ChangeTypeLink type="button" onClick={() => navigate("/choose_profile")}>
        사용자 유형 바꾸기 (User Type) ›
      </ChangeTypeLink>
      <UserIdText>User ID  <span>{user.id}</span></UserIdText>
      <SettingsGrid>
        <UserProfile />
        {user.healthcare_professional && <ProfessionalProfile />}
      </SettingsGrid>
      {user.healthcare_professional?.is_admin && <HospitalAdminProfile />}
    </PageWrapper>
  );
}

const ProfileSettingsDiv = styled.div`
  background: white;
  border: 1px solid #eee;
  padding: 28px;
  border-radius: 16px;

  h2 {
    font-size: 18px;
    font-weight: 700;
    margin-bottom: 24px;
    color: #1d1d1f;
  }

  h3 {
    font-size: 15px;
    font-weight: 600;
    margin: 0 0 10px;
    color: #1d1d1f;
  }

  p {
    font-size: 14px;
    color: #555;
    margin-bottom: 8px;
  }

  & > div {
    padding: 20px;
    border: 1px solid #eee;
    border-radius: 12px;
    margin-bottom: 16px;

    &:last-child {
      margin-bottom: 0;
    }
  }

  @media ${MOBILE_MEDIA} {
    width: 100%;
    padding: 16px;

    & > div {
      padding: 16px;
    }
  }
`;

function UserProfile() {
  const { user } = useContext(UserContext);
  const [isChangePasswordDialogOpen, setIsChangePasswordDialogOpen] =
    useState(false);
  const [isAddPasswordAuthDialogOpen, setIsAddPasswordAuthDialogOpen] =
    useState(false);
  const [isDeleteAccountDialogOpen, setIsDeleteAccountDialogOpen] =
    useState(false);
  const [isEditEmailDialogOpen, setIsEditEmailDialogOpen] = useState(false);

  const queryClient = useQueryClient();
  const addGoogleAuthMutation = useMutation({
    mutationFn: addGoogleAuth,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["currentUser"],
      });
    },
    onError: (e) => {
      alert("Google auth failed: " + e.message);
    },
  });
  const deleteGoogleAuthMutation = useMutation({
    mutationFn: removeGoogleAuth,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["currentUser"],
      });
    },
    onError: (e) => {
      alert("Google auth removal failed:\n" + e.message);
    },
  });
  const deletePasswordAuthMutation = useMutation({
    mutationFn: removePasswordAuth,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["currentUser"],
      });
    },
    onError: (e) => {
      alert("Password auth removal failed:\n" + e.message);
    },
  });

  const editSelfMutation = useMutation({
    mutationFn: ({
      email,
      receive_email_updates,
    }: {
      email?: string;
      receive_email_updates?: boolean;
    }) => editSelf(email, receive_email_updates),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["currentUser"],
      });
    },
    onError: (e) => {
      alert("change failed: " + e.message);
    },
  });

  return (
    <ProfileSettingsDiv>
      <h2>User Settings</h2>
      <div>
        <h3>Password Auth</h3>
        {user.password_auth ? (
          <>
            <p>
              Password authentication with username : <strong>{user.password_auth.username}</strong>
            </p>
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                justifyContent: "end",
                gap: "12px",
              }}
            >
              <BlackButton
                onClick={() => setIsChangePasswordDialogOpen(true)}
              >
                <Edit style={{ fontSize: "16px" }} /> Change
              </BlackButton>
              <DangerButton
                onClick={() => deletePasswordAuthMutation.mutate()}
              >
                <DeleteOutline style={{ fontSize: "16px" }} /> Remove
              </DangerButton>
            </div>
          </>
        ) : (
          <>
            <p>You are not using password authentication.</p>
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                justifyContent: "end",
                gap: "12px",
              }}
            >
              <PrimaryButton
                onClick={() => setIsAddPasswordAuthDialogOpen(true)}
              >
                Add password auth
              </PrimaryButton>
            </div>
          </>
        )}
      </div>
      <ChangePasswordDialog
        open={isChangePasswordDialogOpen}
        onClose={() => setIsChangePasswordDialogOpen(false)}
      />
      <AddPasswordAuthDialog
        open={isAddPasswordAuthDialogOpen}
        onClose={() => setIsAddPasswordAuthDialogOpen(false)}
      />
      <div>
        <h3>Google Auth</h3>
        {user.google_auth ? (
          <>
            <p>You are using google authentication.</p>
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                justifyContent: "end",
              }}
            >
              <PrimaryNagativeButton
                onClick={() => deleteGoogleAuthMutation.mutate()}
              >
                Remove google auth
              </PrimaryNagativeButton>
            </div>
          </>
        ) : (
          <>
            <p>You are not using google authentication.</p>
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                justifyContent: "end",
              }}
            >
              <GoogleLogin
                text="continue_with"
                onSuccess={(response) => {
                  if (response.credential)
                    addGoogleAuthMutation.mutate(response.credential);
                }}
              />
            </div>
          </>
        )}
      </div>
      <div>
        <h3>E-Mail</h3>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <p>
            Your E-Mail : <strong>{user.email ?? "Not Registered"}</strong>
          </p>
          <PrimaryButton onClick={() => setIsEditEmailDialogOpen(true)} style={{ padding: "8px 16px", fontSize: "13px" }}>
            +
          </PrimaryButton>
        </div>
        <div style={{ height: "8px" }}></div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <p>
            Receive E-Mail updates: <strong>{user.receive_email_updates ? "Yes" : "No"}</strong>
          </p>
          <label style={{ position: "relative", display: "inline-block", width: "44px", height: "24px" }}>
            <input
              type="checkbox"
              checked={user.receive_email_updates}
              onChange={() =>
                editSelfMutation.mutate(
                  { receive_email_updates: !user.receive_email_updates },
                  {
                    onSuccess: () => {
                      alert(
                        `You are now ${user.receive_email_updates ? "not " : ""}receiving email updates`,
                      );
                    },
                  },
                )
              }
              style={{ opacity: 0, width: 0, height: 0 }}
            />
            <span style={{
              position: "absolute",
              cursor: "pointer",
              top: 0, left: 0, right: 0, bottom: 0,
              backgroundColor: user.receive_email_updates ? "#00B167" : "#ccc",
              borderRadius: "24px",
              transition: "0.3s",
            }}>
              <span style={{
                position: "absolute",
                content: '""',
                height: "18px",
                width: "18px",
                left: user.receive_email_updates ? "22px" : "3px",
                bottom: "3px",
                backgroundColor: "white",
                borderRadius: "50%",
                transition: "0.3s",
              }} />
            </span>
          </label>
        </div>
      </div>
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ color: "#E53935", fontWeight: 600, fontSize: "15px" }}>Delete account</span>
          <DangerButton
            onClick={() => setIsDeleteAccountDialogOpen(true)}
          >
            <DeleteOutline style={{ fontSize: "16px" }} /> Delete Account
          </DangerButton>
        </div>
        <DeleteAccountDialog
          open={isDeleteAccountDialogOpen}
          onClose={() => setIsDeleteAccountDialogOpen(false)}
        />
        <EditEmailDialog
          open={isEditEmailDialogOpen}
          onClose={() => setIsEditEmailDialogOpen(false)}
        />
      </div>
    </ProfileSettingsDiv>
  );
}

function EditEmailDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user } = useContext(UserContext);
  const [email, setEmail] = useState(user?.email ?? "");

  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (email: string) => editSelf(email),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["currentUser"],
      });
      alert("Email updated");
      onClose();
    },
    onError: (e) => {
      alert("Email update failed: " + e.message);
    },
  });

  useEffect(() => {
    if (open) {
      setEmail(user?.email ?? "");
    }
  }, [open, user?.email]);

  return (
    <Dialog open={open} onClose={onClose}>
      <DialogTitle>Edit email</DialogTitle>
      <DialogContent>
        <label>
          Email:
          <TextInput
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="your@email.com"
          />
        </label>
      </DialogContent>
      <DialogActions>
        <PrimaryNagativeButton onClick={onClose}>Cancel</PrimaryNagativeButton>
        <PrimaryButton onClick={() => mutation.mutate(email)}>
          Confirm
        </PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}

function DeleteAccountDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: deleteAccount,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [],
      });
    },
  });

  const memberListQuery = useQuery({
    queryKey: ["hospital", "member"],
    queryFn: getMembers,
  });

  const { user } = useContext(UserContext);
  const shouldDisplayWarning =
    user.healthcare_professional?.is_admin &&
    memberListQuery.data?.filter((e: any) => e.approved && e.is_admin)
      .length === 1;

  return (
    <Dialog open={open} onClose={onClose} fullWidth={true}>
      <DialogTitle>Delete account</DialogTitle>
      <DialogContent>
        <p style={{ color: "red" }}>Warning: This action is irreversible.</p>
        {shouldDisplayWarning && (
          <p style={{ color: "red" }}>
            Warning: You are the only admin in this hospital. If you delete your
            account, there will be no admin in this hospital.
            <br />
            We recommend you to add another admin before deleting your account.
          </p>
        )}
      </DialogContent>
      <DialogActions>
        <PrimaryButton onClick={onClose}>Cancel</PrimaryButton>
        <PrimaryNagativeButton
          onClick={() => {
            mutation.mutate();
            onClose();
          }}
        >
          Delete
        </PrimaryNagativeButton>
      </DialogActions>
    </Dialog>
  );
}

function AddPasswordAuthDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({
      username,
      password,
    }: {
      username: string;
      password: string;
    }) => addPasswordAuth(username, password),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["currentUser"],
      });
      onClose();
    },
    onError: (e) => {
      alert("Add password auth failed: " + e.message);
    },
  });

  const handleSubmit = () => {
    if (password !== confirmPassword) {
      alert("Password and confirm password does not match");
      return;
    }
    mutation.mutate({ username, password });
  };

  const isUsernameValid = useMemo(
    () => /^[a-zA-Z0-9]+$/.test(username),
    [username],
  );

  return (
    <Dialog open={open} onClose={onClose} fullWidth={true}>
      <DialogTitle>Add password auth</DialogTitle>
      <DialogContent>
        <label>
          Username:
          <TextInput
            onChange={(e) => setUsername(e.target.value)}
            style={{
              borderColor: !isUsernameValid ? "red" : undefined,
            }}
          ></TextInput>
        </label>
        <label>
          Password:
          <PasswordInput
            variant="text"
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <label>
          Confirm password:
          <PasswordInput
            variant="text"
            autoComplete="new-password"
            onChange={(e) => setConfirmPassword(e.target.value)}
            style={{
              borderColor: password !== confirmPassword ? "red" : undefined,
            }}
          />
        </label>
        <p style={{ margin: "4px 0 8px", fontSize: 13, color: "#86868b" }}>{PASSWORD_RULE}</p>
      </DialogContent>
      <DialogActions>
        <PrimaryNagativeButton onClick={onClose}>Cancel</PrimaryNagativeButton>
        <PrimaryButton onClick={handleSubmit} disabled={!isUsernameValid}>
          Confirm
        </PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}

function ChangePasswordDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["currentUser"],
      });
      alert("Password changed");
      onClose();
    },
    onError: (e) => {
      alert("Password change failed: " + e.message);
    },
  });

  const handleSubmit = () => {
    if (newPassword !== confirmNewPassword) {
      alert("New password and confirm password does not match");
      return;
    }
    mutation.mutate(newPassword);
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth={true}>
      <DialogTitle>Change password</DialogTitle>
      <DialogContent>
        <label>
          New password:
          <PasswordInput
            variant="text"
            autoComplete="new-password"
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </label>
        <label>
          Confirm new password:
          <PasswordInput
            variant="text"
            autoComplete="new-password"
            onChange={(e) => setConfirmNewPassword(e.target.value)}
            style={{
              borderColor:
                newPassword !== confirmNewPassword ? "red" : undefined,
            }}
          />
        </label>
        <p style={{ margin: "4px 0 8px", fontSize: 13, color: "#86868b" }}>{PASSWORD_RULE}</p>
      </DialogContent>
      <DialogActions>
        <PrimaryButton onClick={onClose}>Cancel</PrimaryButton>
        <PrimaryButton onClick={handleSubmit}>Confirm</PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}

function ProfessionalProfile() {
  const { language } = useLanguage();
  const { user } = useContext(UserContext);

  const ethnicityQuery = useQuery({
    queryKey: ["ethnicity"],
    queryFn: getEthnicityList,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const instrumentQuery = useQuery({
    queryKey: ["instrument"],
    queryFn: getInstrumentList,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const queryClient = useQueryClient();
  const updateMutation = useMutation({
    mutationFn: updateProfessional,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["currentUser"],
      });
    },
  });

  const [isChangeHospitalDialogOpen, setIsChangeHospitalDialogOpen] =
    useState(false);

  const memberListQuery = useQuery({
    queryKey: ["hospital", "member"],
    queryFn: getMembers,
  });

  const shouldDisplayWarning =
    user.healthcare_professional.is_admin &&
    memberListQuery.data?.filter((e: any) => e.approved && e.is_admin)
      .length === 1;

  return (
    <ProfileSettingsDiv>
      <h2>Healthcare Professional Settings</h2>
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          gap: "16px",
          alignItems: "center",
        }}
      >
        <p style={{ flexGrow: 1 }}>
          Your hospital is
          <Reactive desktop={<span> </span>} mobile={<br />} />
          <strong>
            {hospitalDisplayName(user.healthcare_professional.hospital, language)}
            (Code : {user.healthcare_professional.hospital.code})
          </strong>
        </p>
        <PrimaryButton onClick={() => setIsChangeHospitalDialogOpen(true)}>
          Change
        </PrimaryButton>

        <ChangeHospitalDialog
          open={isChangeHospitalDialogOpen}
          onClose={() => setIsChangeHospitalDialogOpen(false)}
        />
      </div>
      {user.healthcare_professional.is_admin && (
        <HospitalNameKoEditor
          hospital={user.healthcare_professional.hospital}
          onSave={updateMyHospitalNameKo}
        />
      )}
      {shouldDisplayWarning && (
        <p style={{ color: "red" }}>
          Warning: You are the only admin in this hospital. If you change your
          hospital, there will be no admin in this hospital.
          <br />
          We recommend you to add another admin before changing hospital.
        </p>
      )}
      <label>
        Role:
        <TextInput
          as="select"
          value={user.healthcare_professional.role}
          onChange={(e) => {
            updateMutation.mutate({
              role: e.target.value,
            });
          }}
        >
          {professionalRoleList.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </TextInput>
      </label>
      <label>
        Default ethnicity:
        <TextInput
          as="select"
          value={user.healthcare_professional.default_ethnicity_id ?? ""}
          onChange={(e) => {
            updateMutation.mutate({
              default_ethnicity_id: e.target.value || null,
            });
          }}
        >
          <option value={""}>(None)</option>
          {ethnicityQuery.data?.map((e: any) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </TextInput>
      </label>
      <label>
        Default instrument:
        <TextInput
          as="select"
          value={user.healthcare_professional.default_instrument_id ?? ""}
          onChange={(e) => {
            updateMutation.mutate({
              default_instrument_id: e.target.value || null,
            });
          }}
        >
          <option value={""}>(None)</option>
          {instrumentQuery.data?.map((e: any) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </TextInput>
      </label>
    </ProfileSettingsDiv>
  );
}

function ChangeHospitalDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [createNewHospital, setCreateNewHospital] = useState(false);
  const [hospitalCode, setHospitalCode] = useState("");
  const hospitalName = useRef("");
  const hospitalNameKo = useRef("");
  const [hospitalCountryId, setHospitalCountryId] = useState("");

  const countryQuery = useQuery({
    queryKey: ["country"],
    queryFn: getCountryList,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const hospitalQuery = useQuery({
    queryKey: ["hospital"],
    queryFn: getHospitalList,
  });

  const queryClient = useQueryClient();

  useEffect(() => {
    if (countryQuery.isSuccess) {
      // 기본은 대한민국(의료인 등록 창과 같다).
      const list = countryQuery.data ?? [];
      setHospitalCountryId((list.find((c: any) => c.code === "KR") ?? list[0])?.id);
    }
  }, [countryQuery.isSuccess]);

  const mutation = useMutation({
    mutationFn: updateProfessionalHospital,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["currentUser"],
      });
      onClose();
    },
  });

  const hospitalId = hospitalQuery.data?.find(
    (e: any) => e.code === hospitalCode,
  )?.id;

  const handleSubmit = () => {
    if (createNewHospital) {
      if (!/^[a-zA-Z0-9]{1,10}$/.test(hospitalCode)) {
        alert("Invalid hospital code");
        return;
      }
      if (!hospitalName.current) {
        alert("Missing field: hospital name");
        return;
      }
      if (hospitalId != null) {
        alert("Hospital code already exists");
        return;
      }
    }

    if (!createNewHospital) {
      if (hospitalId == null) {
        alert("Hospital not found");
        return;
      }
    }
    const hospitalData = createNewHospital
      ? {
          name: hospitalName.current,
          name_ko: hospitalNameKo.current.trim() || null,
          country_id: hospitalCountryId,
          code: hospitalCode,
        }
      : {
          id: hospitalQuery.data.find((e: any) => e.code === hospitalCode)?.id,
        };

    mutation.mutate(hospitalData);
  };

  const [isHospitalSelectorOpen, setIsHospitalSelectorOpen] = useState(false);

  return (
    <Dialog open={open} onClose={onClose} fullWidth={true}>
      <DialogTitle>Change hospital</DialogTitle>
      <DialogContent>
        <label>
          Join existing hospital
          <input
            type="radio"
            checked={!createNewHospital}
            onChange={(e) => setCreateNewHospital(!e.target.checked)}
          />
        </label>
        <br />
        <label>
          Register new hospital
          <input
            type="radio"
            checked={createNewHospital}
            onChange={(e) => setCreateNewHospital(e.target.checked)}
          />
        </label>
        <div style={{ height: "16px" }}></div>

        {createNewHospital ? (
          <div>
            <label>
              Hospital name:
              <TextInput
                placeholder="Hospital name"
                onChange={(e) => (hospitalName.current = e.target.value)}
              ></TextInput>
            </label>
            <label>
              Korean name (optional):
              <TextInput
                placeholder="한글 병원 이름 (선택)"
                onChange={(e) => (hospitalNameKo.current = e.target.value)}
              ></TextInput>
            </label>
            <label>
              Hospital country:
              <TextInput
                as="select"
                value={hospitalCountryId}
                onChange={(e) => setHospitalCountryId(e.target.value)}
              >
                {countryQuery.data?.map((e: any) => (
                  <option key={e.id} value={e.id}>
                    {e.name}({e.code})
                  </option>
                ))}
              </TextInput>
            </label>
          </div>
        ) : null}
        <label>
          Hospital code:
          <TextInput
            value={hospitalCode}
            onChange={(e) => setHospitalCode(e.target.value)}
            style={{
              borderColor:
                (createNewHospital && hospitalId != null) ||
                (!createNewHospital && hospitalId == null)
                  ? "red"
                  : undefined,
            }}
          ></TextInput>
        </label>
        {!createNewHospital && (
          <PrimaryButton onClick={() => setIsHospitalSelectorOpen(true)}>
            Select hospital
          </PrimaryButton>
        )}
        <HospitalSelector
          open={isHospitalSelectorOpen}
          onClose={() => setIsHospitalSelectorOpen(false)}
          onSelect={(hospital) => {
            setHospitalCode(hospital.code);
            setIsHospitalSelectorOpen(false);
          }}
        />
      </DialogContent>
      <DialogActions>
        <PrimaryButton onClick={handleSubmit}>Confirm</PrimaryButton>
        <PrimaryButton onClick={onClose}>Cancel</PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}

const Table = styled.table`
  width: 100%;
  text-align: center;
  border-collapse: collapse;

  & th {
    padding: 12px 8px;
    font-size: 13px;
    font-weight: 500;
    color: #86868b;
    border-bottom: 1px solid #eee;
    text-align: left;
  }

  & td {
    padding: 14px 8px;
    font-size: 14px;
    border-bottom: 1px solid #f5f5f5;
    text-align: left;
  }

  & tr:last-child td {
    border-bottom: none;
  }
`;

const MemberCardsWrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const MemberCard = styled.div`
  border: 1px solid lightgray;
  border-radius: 12px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;

  & > div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
`;

const MemberCardLabel = styled.span`
  font-weight: 600;
  min-width: 80px;
`;

type MemberListItem = {
  user_id: string;
  name: string;
  approved: boolean;
  is_admin: boolean;
};

function MemberListTable({
  members,
  onEdit,
  onDelete,
}: {
  members: MemberListItem[];
  onEdit: (userId: string, data: { approved?: true; is_admin?: true }) => void;
  onDelete: (userId: string) => void;
}) {
  const { user } = useContext(UserContext);
  return (
    <Table>
      <thead>
        <tr>
          <th>User ID</th>
          <th>Name</th>
          <th>Approve</th>
          <th>Reject/Kick</th>
          <th>Admin</th>
        </tr>
      </thead>
      <tbody>
        {members.map((e) => (
          <tr key={e.user_id}>
            <td>{e.user_id}</td>
            <td>{e.name}</td>
            <td>
              {e.approved ? (
                "Approved"
              ) : (
                <PrimaryButton
                  onClick={() => onEdit(e.user_id, { approved: true })}
                >
                  Approve
                </PrimaryButton>
              )}
            </td>
            <td>
              {user?.id === e.user_id ? (
                "You"
              ) : e.is_admin ? (
                <></>
              ) : (
                <PrimaryButton onClick={() => onDelete(e.user_id)}>
                  {e.approved ? "Kick" : "Reject"}
                </PrimaryButton>
              )}
            </td>
            <td>
              {e.is_admin ? (
                "Is admin"
              ) : !e.approved ? (
                <></>
              ) : (
                <PrimaryButton
                  onClick={() => {
                    if (
                      confirm(
                        "Admins can approve new member as well as kick/reject non-admin members and can't be kicked.\nAre you sure you want to set this user as admin?",
                      )
                    )
                      onEdit(e.user_id, { is_admin: true });
                  }}
                >
                  Set as admin
                </PrimaryButton>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function MemberListCards({
  members,
  onEdit,
  onDelete,
}: {
  members: MemberListItem[];
  onEdit: (userId: string, data: { approved?: true; is_admin?: true }) => void;
  onDelete: (userId: string) => void;
}) {
  const { user } = useContext(UserContext);
  return (
    <MemberCardsWrapper>
      {members.map((e) => (
        <MemberCard key={e.user_id}>
          <div>
            <MemberCardLabel>User ID</MemberCardLabel>
            <span style={{ fontSize: "14px" }}>{e.user_id}</span>
          </div>
          <div>
            <MemberCardLabel>Name</MemberCardLabel>
            <span>{e.name}</span>
          </div>
          <div>
            <MemberCardLabel>Approve</MemberCardLabel>
            {e.approved ? (
              "Approved"
            ) : (
              <PrimaryButton
                onClick={() => onEdit(e.user_id, { approved: true })}
              >
                Approve
              </PrimaryButton>
            )}
          </div>
          {user?.id !== e.user_id && !e.is_admin && (
            <div>
              <MemberCardLabel>Reject/Kick</MemberCardLabel>
              <PrimaryButton onClick={() => onDelete(e.user_id)}>
                {e.approved ? "Kick" : "Reject"}
              </PrimaryButton>
            </div>
          )}
          <div>
            <MemberCardLabel>Admin</MemberCardLabel>
            {e.is_admin ? (
              "Is admin"
            ) : !e.approved ? (
              <></>
            ) : (
              <PrimaryButton
                onClick={() => {
                  if (
                    confirm(
                      "Admins can approve new member as well as kick/reject non-admin members and can't be kicked.\nAre you sure you want to set this user as admin?",
                    )
                  )
                    onEdit(e.user_id, { is_admin: true });
                }}
              >
                Set as admin
              </PrimaryButton>
            )}
          </div>
        </MemberCard>
      ))}
    </MemberCardsWrapper>
  );
}

function HospitalAdminProfile() {
  const memberListQuery = useQuery({
    queryKey: ["hospital", "member"],
    queryFn: getMembers,
  });
  const queryClient = useQueryClient();
  const deleteMutation = useMutation({
    mutationFn: deleteMember,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["hospital", "member"],
      });
    },
  });

  const editMutation = useMutation({
    mutationFn: ({
      userId,
      data,
    }: {
      userId: string;
      data: {
        approved?: true;
        is_admin?: true;
      };
    }) => {
      return editMember(userId, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["hospital", "member"],
      });
    },
  });

  const [tab, setTab] = useState<"members" | "study">("members");

  return (
    <ProfileSettingsDiv>
      <h2>Hospital Admin Settings</h2>
      <div>
        <TabBar>
          <TabButton
            $active={tab === "members"}
            onClick={() => setTab("members")}
          >
            Member list
          </TabButton>
          <TabButton $active={tab === "study"} onClick={() => setTab("study")}>
            연구설정
          </TabButton>
        </TabBar>

        {tab === "members" ? (
          <Reactive
            desktop={
              <MemberListTable
                members={memberListQuery.data ?? []}
                onEdit={(userId, data) => editMutation.mutate({ userId, data })}
                onDelete={(userId) => deleteMutation.mutate(userId)}
              />
            }
            mobile={
              <MemberListCards
                members={memberListQuery.data ?? []}
                onEdit={(userId, data) => editMutation.mutate({ userId, data })}
                onDelete={(userId) => deleteMutation.mutate(userId)}
              />
            }
          />
        ) : (
          <StudyAlertSettings />
        )}
      </div>
    </ProfileSettingsDiv>
  );
}

const TabBar = styled.div`
  display: flex;
  gap: 4px;
  border-bottom: 1px solid #e5e7eb;
  margin-bottom: 16px;
`;

const TabButton = styled.button<{ $active: boolean }>`
  background: none;
  border: none;
  padding: 10px 16px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  color: ${(p) => (p.$active ? "#16a34a" : "#6b7280")};
  border-bottom: 2px solid
    ${(p) => (p.$active ? "#16a34a" : "transparent")};
  margin-bottom: -1px;
`;

const RecipientRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  margin-bottom: 8px;
`;

function StudyAlertSettings() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");

  const recipientQuery = useQuery({
    queryKey: ["alert_recipient"],
    queryFn: getAlertRecipients,
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["alert_recipient"] });

  const addMutation = useMutation({
    mutationFn: addAlertRecipient,
    onSuccess: () => {
      setEmail("");
      invalidate();
    },
    onError: (e: any) => {
      alert(
        e?.code === 409
          ? "이미 등록된 이메일입니다."
          : "이메일을 등록하지 못했습니다. 형식을 확인해주세요.",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAlertRecipient,
    onSuccess: invalidate,
  });

  const handleAdd = () => {
    const trimmed = email.trim();
    if (!trimmed) return;
    addMutation.mutate(trimmed);
  };

  return (
    <div style={{ marginTop: "24px" }}>
      <h3>연구설정 — 알림 수신자</h3>
      <p style={{ fontSize: "13px", color: "#6b7280", margin: "0 0 12px 0" }}>
        연구 등록 환자에서 이상 값이 입력될 때 query 알림을 받을 이메일을
        등록합니다.
      </p>

      <div style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
        <TextInput
          type="email"
          placeholder="이메일 주소"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          style={{ flex: 1 }}
        />
        <PrimaryButton onClick={handleAdd} disabled={addMutation.isPending}>
          추가
        </PrimaryButton>
      </div>

      {recipientQuery.data && recipientQuery.data.length === 0 && (
        <p style={{ fontSize: "13px", color: "#9ca3af" }}>
          등록된 수신자가 없습니다.
        </p>
      )}
      {recipientQuery.data?.map((r) => (
        <RecipientRow key={r.id}>
          <span>{r.email}</span>
          <DangerButton
            onClick={() => deleteMutation.mutate(r.id)}
            style={{ padding: "4px 12px", fontSize: "13px" }}
          >
            삭제
          </DangerButton>
        </RecipientRow>
      ))}
    </div>
  );
}
